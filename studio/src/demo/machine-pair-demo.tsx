import { MachineGraphView } from "@samhagman/fast-ux-kit/machine-graph";
import { machineLabCases, type MachineLabCase } from "@/demo/machine-lab-data";

/**
 * Two canvases on one page (`?pair`, as on the Machine Tree page): the chosen example on top and
 * the next one below, each a full Machine Graph. Every id a view renders is its own, so neither
 * borrows the other's arrowheads, dot grid or screen-reader descriptions, and the page repeats
 * no id.
 */
export function MachinePairDemo({
  lab,
  dir,
}: {
  readonly lab: MachineLabCase;
  readonly dir?: "rtl" | undefined;
}) {
  const other = machineLabCases[(machineLabCases.indexOf(lab) + 1) % machineLabCases.length]!;
  return (
    <div data-demo-pair className="grid h-full min-h-0 grid-rows-2 gap-4">
      {[lab, other].map((c) => (
        <MachineGraphView
          key={c.id}
          defaultDocument={c.document}
          runtime={c.options}
          scenarios={c.scenarios}
          dir={dir}
          className="h-full min-h-0 max-sm:rounded-none max-sm:border-x-0"
        />
      ))}
    </div>
  );
}
