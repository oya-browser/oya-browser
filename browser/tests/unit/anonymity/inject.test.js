/**
 * Unit tests for the composed sources (anonymity/inject.js): when a page or worker source covers
 * the blob workers it starts, and that it is unchanged when it does not.
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { buildStockWorkerScript, buildWorkerScript, buildInjectionScript } = require('../../../anonymity/inject.js');
const { generateProfile } = require('../../../anonymity/fingerprint');

/** What the fake worker source reads as. */
const SOURCE = '/* persona */';
const META = { brands: [{ brand: 'Google Chrome', version: '152' }], fullVersionList: [], platform: 'macOS' };

describe('worker sources that cover', () => {
  it('a covering worker source hands its own text to the blob workers it starts', () => {
    const made = [];
    /** Stands in for the browser's Blob. */
    class Blob {
      /** Keep the parts a covered worker would run. */
      constructor(parts) {
        this.parts = parts;
      }
      /** Read by the cover to tell a blob from anything else. */
      get type() {
        return '';
      }
    }
    /** Stands in for the browser's URL. */
    function URL() {}
    URL.createObjectURL = (blob) => `blob:test/${made.push(blob)}`;
    URL.revokeObjectURL = () => {};
    /** A worker constructor that accepts anything. */
    class Worker {}
    const self = { Blob, URL, Worker };
    self.self = self;
    vm.createContext(self);
    const source = buildStockWorkerScript(META, { coverWorkers: true });
    vm.runInContext(source, self);
    new self.Worker(self.URL.createObjectURL(new Blob(['nested'])));
    assert.equal(made.at(-1).parts[0], source);
  });

  it('a worker source built without the option is the plain function it has always been', () => {
    const source = buildStockWorkerScript(META);
    assert.match(source, /^\(function\(\) \{\n'use strict';\n/);
    assert.doesNotMatch(source, /Blob workers/);
  });

  it('a persona worker source covers only when asked to, like the stock one', () => {
    const profile = generateProfile({ seed: 'inject-test' });
    assert.match(buildWorkerScript(profile), /^\(function\(\) \{\n'use strict';\n/);
    assert.match(buildWorkerScript(profile, { coverWorkers: true }), /Blob workers/);
  });

  it('a covering worker source, which a page can read back, carries what a worker answers and nothing else of the persona', () => {
    const persona = generateProfile({ seed: 'inject-test' });
    const secret = {
      id: 'persona-id-1',
      name: 'Work account',
      proxy: { host: 'proxy.test', password: 'proxy-pass-1' },
    };
    const source = buildWorkerScript({ ...persona, ...secret }, { coverWorkers: true });
    for (const value of ['persona-id-1', 'Work account', 'proxy.test', 'proxy-pass-1', 'noiseSeed']) {
      assert.ok(!source.includes(value), `${value} stays out of the worker source`);
    }
    assert.ok(source.includes(JSON.stringify(persona.navigator.languages)));
    assert.ok(source.includes(JSON.stringify(persona.webgl.unmaskedRenderer)));
    assert.ok(source.includes(JSON.stringify(persona.timezone)), 'a covered worker says the time zone its page says');
  });

  it('a page source carries the worker source only when it is given one', () => {
    assert.doesNotMatch(buildInjectionScript(null), /Blob workers/);
    assert.ok(buildInjectionScript(null, { workerSource: SOURCE }).includes(JSON.stringify(SOURCE)));
  });
});
