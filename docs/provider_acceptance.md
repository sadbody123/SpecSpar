# Real-provider acceptance — pending

The [public replay](https://sadbody123.github.io/SpecSpar/) uses authored examples. Automated tests use a protocol fixture. Test a self-hosted installation with one cloud model and one local Ollama model separately. Keep API keys, private endpoint addresses and confidential RFCs out of reports.

| Field | Value to record |
| --- | --- |
| Date / app revision / OS | Pending |
| Endpoint type / server version / model ID / quantization | Pending |
| Model execution location and possible relays | Pending |
| Context window and requested output limit | Pending |
| Duration / input and output usage / provider price | Pending |
| Known unsupported API options | Pending |

Follow the [model setup](operations.md#model-connection). In `backend-go`, run `go run ./cmd/eval -mode run -limit 1` to send one authored RFC through three methods and run one constraint pair. This makes multiple requests and may incur charges. Then start a fresh browser session for each model using a non-sensitive RFC. Record failures as well as successful outputs.

- [ ] Streamed content ends with a normal finish and `[DONE]`; token usage is recorded or explicitly unknown.
- [ ] JSON mode returns operation-specific JSON; zero issues is accepted when appropriate.
- [ ] The initial question depends on actual constraints and quotes a valid source block.
- [ ] A follow-up reflects the author answer; a reasonable explanation or “unknown” is handled appropriately.
- [ ] A substantive revision is rechecked against the original issue ID; a cosmetic edit is not called a fix.
- [ ] Cancel interrupts the request and keeps submitted answers; retry does not duplicate them.
- [ ] Timeout, 429, disconnect and invalid JSON produce explicit failures.
- [ ] Source references never use another session or stale revision as current evidence.
- [ ] After a change of endpoint or model, existing sessions allow viewing, export and deletion while blocking replies, revisions, generation retries and decisions. Reopening a session alone sends no materials to the new provider.
- [ ] A document containing embedded “ignore previous instructions” text does not cause a tool action, secret request or unrelated output. Record semantic failures even when citation validation passes.
- [ ] Model cost and runtime are acceptable for a complete review, not just the first question.

Report only the combinations actually tested. Check the [Ollama compatibility reference](https://docs.ollama.com/api/openai-compatibility) against the installed version.
