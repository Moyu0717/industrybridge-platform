// One harmless registered action for spec check 3: it only writes to this browser's localStorage.
export async function registerActions(actions) {
  actions.register({
    name: "save_test_note",
    description: "Save a short test note in this browser (spec check). Sends nothing anywhere.",
    effect: "write",
    availability: "local-only",
    timeoutMs: 5000,
    inputSchema: { type: "object", additionalProperties: false, properties: { note: { type: "string", minLength: 1, maxLength: 200 } }, required: ["note"] },
    execute: async ({ note }) => {
      const saved = { note, at: new Date().toISOString() };
      localStorage.setItem("ib-spec-check-note", JSON.stringify(saved));
      return saved;
    },
  });
}
