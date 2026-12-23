/** Picks the example in the editor. */
import { EXAMPLE_GROUPS, EXAMPLES, type Example } from './examples';

/** One native list, so every example works by keyboard and on a phone. */
export default function ExampleSelect({
  selected,
  select,
}: {
  /** The open document. */ selected: Example;
  /** Switch without interrupting the active run. */ select: (id: Example) => void;
}) {
  return (
    <label className="sdk-example">
      Choose from {EXAMPLES.length} examples
      <select className="field" value={selected} onChange={(event) => select(event.target.value as Example)}>
        {Object.entries(EXAMPLE_GROUPS).map(([group, names]) => (
          <optgroup key={group} label={group}>
            {names.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
