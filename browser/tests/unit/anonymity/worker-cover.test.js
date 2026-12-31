/**
 * Unit tests for the blob-worker cover (anonymity/worker-cover.js): which workers a page starts
 * get the worker source first, and that a site's worker starts whatever the cover does.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { buildMaskPreamble } = require('../../../anonymity/stealth.js');
const { buildWorkerCoverBody } = require('../../../anonymity/worker-cover.js');

/** What the fake worker source reads as. */
const SOURCE = '/* persona */';

/** A scope with fake Blob, URL and worker constructors that record what the browser was asked for. */
function scope({ refuse = () => false, without = [] } = {}) {
  const built = [];
  const revoked = [];
  const blobs = new Map();
  /** Stands in for the browser's Blob. */
  class Blob {
    /** Keep the parts so a test can read what a covered worker would run. */
    constructor(parts, options = {}) {
      this.parts = parts;
      this.kind = options.type || '';
    }
    /** The content type, read through the prototype getter as the cover does. */
    get type() {
      if (!(this instanceof Blob)) throw new TypeError('Illegal invocation');
      return this.kind;
    }
  }
  /** Stands in for the parent of both worker constructors. */
  class EventTarget {}
  /** A worker constructor that records its arguments, or refuses them. */
  const worker = () =>
    class extends EventTarget {
      /** Record what reached the browser. */
      constructor(...args) {
        super();
        if (refuse(args[0])) throw new TypeError('refused');
        built.push(args);
      }
    };
  /** Stands in for the browser's URL. */
  function URL() {}
  URL.createObjectURL = (blob) => {
    const url = `blob:test/${blobs.size + 1}`;
    blobs.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = (url) => void revoked.push(url);
  const self = { Blob, URL, EventTarget, Worker: worker(), SharedWorker: worker() };
  for (const name of without) delete self[name];
  self.self = self;
  vm.createContext(self);
  return { self, built, revoked, blobs, Blob };
}

/** Run the cover in a scope, as the injection does. */
function covered(options) {
  const s = scope(options);
  s.preamble = buildMaskPreamble();
  const body = `'use strict';${s.preamble}${buildWorkerCoverBody('workerSource')}`;
  vm.compileFunction(body, ['workerSource'], { parsingContext: s.self })(SOURCE);
  return s;
}

/** A blob the page made, and its URL. */
function pageBlob(s, type = 'text/javascript') {
  const blob = new s.Blob(['postMessage(1)'], { type });
  return { blob, url: s.self.URL.createObjectURL(blob) };
}

describe('blob-worker cover', () => {
  it('starts a worker built from a blob URL with the worker source ahead of the page script', () => {
    const s = covered();
    const { blob, url } = pageBlob(s);
    new s.self.Worker(url, { name: 'w' });
    const [[coveredUrl, options]] = s.built;
    assert.notEqual(coveredUrl, url);
    assert.deepEqual(options, { name: 'w' });
    assert.equal(s.blobs.get(coveredUrl).parts.length, 3);
    assert.deepEqual([...s.blobs.get(coveredUrl).parts.slice(0, 2)], [SOURCE, '\n']);
    assert.equal(s.blobs.get(coveredUrl).parts[2], blob);
  });

  it("keeps the page blob's content type, which is what makes a module worker a module", () => {
    const s = covered();
    const { url } = pageBlob(s, 'application/javascript');
    new s.self.SharedWorker(url);
    assert.equal(s.blobs.get(s.built[0][0]).type, 'application/javascript');
  });

  it('does not treat something that is not a blob, such as a media source, as a worker script', () => {
    const s = covered();
    const url = s.self.URL.createObjectURL({ type: 'video/mp4' });
    new s.self.Worker(url);
    assert.deepEqual(s.built, [[url]]);
  });

  it('gives two workers built from the same blob URL the same covered URL, so a shared worker stays shared', () => {
    const s = covered();
    const { url } = pageBlob(s);
    new s.self.SharedWorker(url);
    new s.self.SharedWorker(url);
    assert.equal(s.built[0][0], s.built[1][0]);
  });

  it('leaves a worker built from an address the page did not make from a blob untouched', () => {
    const s = covered();
    new s.self.Worker('https://site.test/w.js');
    new s.self.Worker('blob:test/unknown');
    assert.deepEqual(s.built, [['https://site.test/w.js'], ['blob:test/unknown']]);
  });

  it('leaves a worker built from anything but a string untouched, and never reads it', () => {
    const s = covered();
    const { url } = pageBlob(s);
    let reads = 0;
    const trusted = { toString: () => (reads++, url) };
    new s.self.Worker(trusted);
    assert.equal(s.built[0][0], trusted);
    assert.equal(reads, 0);
  });

  it('starts the worker from the page URL when the covered one is refused', () => {
    let known = '';
    const s = covered({ refuse: (url) => url !== known });
    known = pageBlob(s).url;
    new s.self.Worker(known);
    assert.deepEqual(s.built, [[known]]);
  });

  it('throws what the browser throws when it refuses the page URL too', () => {
    const s = covered({ refuse: () => true });
    assert.throws(() => new s.self.Worker(pageBlob(s).url), /refused/);
  });

  it('revokes the covered URL with the page URL, and covers that URL no longer', () => {
    const s = covered();
    const { url } = pageBlob(s);
    new s.self.Worker(url);
    s.self.URL.revokeObjectURL(url);
    assert.deepEqual(s.revoked, [s.built[0][0], url]);
    new s.self.Worker(url);
    assert.equal(s.built[1][0], url);
  });

  it('covers a URL a same-origin child frame made, and forgets it when that frame goes away', () => {
    const top = covered();
    top.self.Function = vm.runInContext('Function', top.self);
    const child = scope();
    child.self.parent = top.self;
    child.self.addEventListener = (type, listener) => (child[type] = listener);
    vm.runInContext(`(function(){'use strict';${top.preamble}${buildWorkerCoverBody('""')}})();`, child.self);
    const { url } = pageBlob(child);
    new top.self.Worker(url);
    child.pagehide();
    new top.self.Worker(url);
    assert.notEqual(top.built[0][0], url);
    assert.equal(top.built[1][0], url);
  });

  it('keeps the constructor shape a page can inspect', () => {
    const s = covered();
    const read = (code) => vm.runInContext(code, s.self);
    assert.equal(read('Worker.prototype.constructor === Worker'), true);
    assert.equal(read('Object.getPrototypeOf(Worker) === EventTarget'), true);
    assert.equal(read('Function.prototype.toString.call(Worker)'), 'function Worker() { [native code] }');
    assert.equal(read('Object.getOwnPropertyNames(SharedWorker).join()'), 'length,name,prototype');
    assert.equal(read('new Worker("x") instanceof Worker'), true);
    assert.throws(() => read('Worker("x")'), TypeError);
  });

  it('covers a worker built through a subclass, which stays an instance of the subclass', () => {
    const s = covered();
    const { url } = pageBlob(s);
    s.self.url = url;
    assert.equal(vm.runInContext('class Mine extends Worker {}; new Mine(url) instanceof Mine', s.self), true);
    assert.notEqual(s.built[0][0], url);
  });

  it('changes nothing in a scope with no worker constructors or no blob URLs, such as a service worker', () => {
    for (const without of [['Worker', 'SharedWorker'], ['Blob'], ['URL']])
      assert.doesNotThrow(() => covered({ without }));
  });
});
