import type { Source } from "../api/client";

type Node = {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
  position?: { start: { line: number }; end: { line: number } };
};

function range(node: Node): { start: number; end: number } | undefined {
  if (node.position)
    return { start: node.position.start.line, end: node.position.end.line };
  const children = node.children?.map(range).filter((item) => item != null);
  if (!children?.length) return undefined;
  return {
    start: Math.min(...children.map((item) => item.start)),
    end: Math.max(...children.map((item) => item.end)),
  };
}

function element(
  tagName: string,
  properties: Record<string, unknown>,
  children: Node[],
): Node {
  return { type: "element", tagName, properties, children };
}

// Parse the complete Markdown tree first. Server blocks provide anchors only;
// they must never become separate Markdown parses. Lists and tables may span
// blocks, so mark the whole structure and expose a focus target for each block.
export function sourceAnchors(blocks: Source["blocks"], highlight?: string) {
  const ranges = blocks.map((block) => ({
    ...block,
    end: block.line + block.text.split("\n").length - 1,
  }));
  return () => (tree: unknown) => {
    const root = tree as Node;
    const children = root.children || [];
    const matching = children.map((node) => {
      if (node.type !== "element") return [];
      const position = range(node);
      if (!position) return [];
      let low = 0,
        high = ranges.length;
      while (low < high) {
        const middle = (low + high) >>> 1;
        if (ranges[middle].end < position.start) low = middle + 1;
        else high = middle;
      }
      const related: typeof ranges = [];
      for (
        let i = low;
        i < ranges.length && ranges[i].line <= position.end;
        i++
      )
        related.push(ranges[i]);
      return related;
    });
    const represented = new Set(matching.flat().map((block) => block.id));
    const anchored = new Set<string>();
    const result: Node[] = [];
    function wrap(nodes: Node[], related: typeof ranges) {
      const fresh = related.filter((block) => !anchored.has(block.id));
      fresh.forEach((block) => anchored.add(block.id));
      const selected = related.some((block) => block.id === highlight);
      const first = fresh[0];
      const anchors = fresh.slice(1).map((block) =>
        element(
          "span",
          {
            id: `block-${block.id}`,
            tabIndex: -1,
            dataBlockId: block.id,
            className: [
              "source-embedded-anchor",
              ...(block.id === highlight ? ["highlight"] : []),
            ],
          },
          [],
        ),
      );
      return element(
        "section",
        {
          ...(first
            ? { id: `block-${first.id}`, tabIndex: -1, dataBlockId: first.id }
            : {}),
          className: ["source-block", ...(selected ? ["highlight"] : [])],
        },
        [
          element(
            "span",
            {
              className: ["line-no", ...(selected ? ["evidence-marker"] : [])],
              ariaHidden: "true",
            },
            [
              {
                type: "text",
                value: first ? String(first.line) : "",
              },
            ],
          ),
          element("div", { className: ["source-block-content"] }, [
            ...anchors,
            ...nodes,
          ]),
        ],
      );
    }
    // Definitions/unsupported notations can have no HTML node. Keep these
    // passages as inert original text so every evidence anchor remains usable.
    const unrendered = ranges.filter((block) => !represented.has(block.id));
    let pending = 0;
    function addSourceBefore(line: number) {
      while (pending < unrendered.length && unrendered[pending].line < line) {
        const block = unrendered[pending++];
        result.push(
          wrap(
            [
              element("pre", { className: ["source-notation"] }, [
                { type: "text", value: block.text },
              ]),
            ],
            [block],
          ),
        );
      }
    }
    let group: { nodes: Node[]; related: typeof ranges } | undefined;
    function flush() {
      if (!group) return;
      result.push(wrap(group.nodes, group.related));
      group = undefined;
    }
    children.forEach((node, index) => {
      if (node.type === "raw") return;
      if (group && node.type === "text" && !node.value?.trim()) {
        group.nodes.push(node);
        return;
      }
      const related = matching[index];
      if (
        group &&
        related.length === group.related.length &&
        related.every((block, i) => block.id === group!.related[i].id)
      ) {
        group.nodes.push(node);
        return;
      }
      flush();
      const position = range(node);
      if (position) addSourceBefore(position.start);
      if (related.length) group = { nodes: [node], related };
      else result.push(node);
    });
    flush();
    addSourceBefore(Infinity);
    root.children = result;
  };
}
