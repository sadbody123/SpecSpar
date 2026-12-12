# SpecSpar evaluation protocol / 评测协议

The 12 authored RFC seeds include real failure modes, reasonable accepted tradeoffs, substantive fixes, partial fixes and cosmetic edits. Ten pairs change only a constraint while keeping the material identical. They are a starting corpus, not a representative real-world benchmark. Expand them with permission-cleared real proposals before making public effectiveness claims.

## Run

Run from `backend-go`. Only `validate` is offline. For `run`, [configure the model](../docs/operations.md#model-connection) in the shell. The collector sends cases to that endpoint. Replace both price placeholders with the provider's rates per million tokens.

```sh
go run ./cmd/eval -mode validate
# Requires your configured real provider and may incur costs:
go run ./cmd/eval -mode run -limit 1
go run ./cmd/eval -mode run -input-usd-per-million PRICE -output-usd-per-million PRICE
```

Validation checks corpus shape without calling a model. Run mode collects **strong generic prompt**, **automatic RFC inspection**, and **SpecSpar rehearsal** outputs from the same provider and model. The `-limit 1` option runs one case through all three methods plus one pair of constraints. It can make multiple billable calls. Baseline prompts in `cmd/eval/main.go` use the same constraints, revisions, answer statement and response validator. Baselines perform a single inspection per version. The rehearsal adds at most one follow-up per issue.

Each condition has at most 4,096 requested output tokens across calls: baselines 2,048 + 2,048; rehearsal 1,024 + up to 3×256 + 2,304. Paired constraints use question generation only. Repeated context can increase input tokens for rehearsal: **this is not total-token parity**. Report actual input/output use and cost, and rerun with adjusted budgets or a matched-cost baseline if one condition is materially more expensive. Missing provider usage is -1 (unknown), never zero. Price is user-supplied and cost remains null if any required quantity is unknown.

The fixed author statement is shared with each issue in automated collection. It is not a simulation of real author behavior, and may be insufficient for an unexpected question. Record that limitation; real interactive utility must be evaluated with authors separately. Generation failures are saved and count as failures, not silently skipped. Each completed run is saved incrementally.

Keep the outputs under `evals/results/<run>/` private.

- `private-runs.json`: method mapping, complete source snapshots, errors, metrics and suggestions. Do not give this to blind reviewers.
- `blind/UUID.md` contains preparation records with method labels hidden. The export can include model names, document names and quotes. Conversation structure may reveal the condition. Review these files before sharing.
- `ratings.csv`: make one independent copy per reviewer. Preserve blanks for missing ratings. “none” identifies a zero-issue output and must be reviewed for false negatives.

## Human review

Give two engineers independent copies of the ratings sheet, redacted reports in randomized order and matching source text with constraints and revisions. Remove model labels and withhold expected answers and method mappings. The generated sheet follows collection order, so shuffle rows consistently with the reports. Use `cases.json` expectations and pair notes only after independent judgments. Report disagreements and retain both ratings.

Record valid issue, citation support (not just quote presence), false positive, incorrect closure of an ineffective revision, constraint adaptation, adopted change, elapsed minutes and notes. Suggested early gates are ≥90% citation support, ≤10% incorrect closure, and ≥80% correct paired adaptation. Denominators must be explicit, including failures and abstentions. Report valid questions, false alarms, missed seeded defects, time and model cost per method. Do not substitute model self-ratings or satisfaction for engineering review.

## Author trial

Copy the blank `author-trial.csv` template to a private location outside the repository. For 10 consenting authors with an upcoming real review, record meaningful changes actually adopted (target 6/10) and voluntary reuse at the next similar task (target 4/10), plus time and reason for non-use. These are early targets. Do not commit completed sheets.

中文说明：协议替身只能证明工程链路，不证明模型有效。当前材料由项目编写，尚需真实 RFC、两位工程师独立盲评及真实作者试用。请保留失败、分歧与成本，不能只挑选成功案例，也不能将未填写的评价当成零分或通过。
