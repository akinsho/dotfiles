# Text Published Under The User's Name

Commit messages, tickets, PR and code review descriptions, review replies, chat messages — anything
that appears as if the user wrote it — MUST be shown to them and approved before it is published
or edited. This holds for corrections too: if something already published is wrong, say what is
wrong and propose the replacement wording, rather than fixing it directly.

Drafting it in the reply costs one message. Publishing it unasked spends their credibility.

## Personal repositories are an exception

In a repository the user is the only consumer of — their dotfiles, personal notes,
a scratch repo — write the commit message and push without showing it first when
asked to commit. Nobody else reads it, and they can rewrite anything there
whenever they like.

The approval step elsewhere is about the people downstream. Text that goes out
under their name gets acted on, and wording they did not expect creates questions
and rework for everyone reading it.

This covers the commit message only. Anything that reaches another person — a PR or
code review description, a ticket, a review reply, a chat message — is still
drafted in the reply for approval, wherever the work happens.

## Pitch it at the reader

The reader wants what changed, why it matters to them, and what they need to do. They are not
reading an account of how the conclusion was reached.

After each new revision, read the description against the diff and update anything the revision
changed. A description that names removed code is trusted and then misleads.

You MUST NOT pad this kind of text with:

- Dependency chains, call stacks, or line-by-line mechanism walkthroughs
- Which tests fail, how many, and the exact assertion output
- Tooling, commands, or the sequence of attempts behind the finding
- Counts and measurements that change nothing for the reader

Short by default. A description is a few lines on what changed and why, plus the template's own
sections; a reviewer cannot retain more, and a long one reads as generated. Add detail only where a
template asks for it or a reviewer asked a question. Write it for the revision being uploaded: no
reasoning about approaches that were never in the change, and no history between revisions.

Screenshots and videos are the exception to keeping it short: they show the change works, which
earns the reviewer's trust faster than prose. Embed them in the description, each on its own line
with a one-line caption, whenever the change has something to see. Saying they are attached is not
enough.

Keep the detail that a reviewer needs in order to judge the change. Cut the rest. If depth
genuinely helps, offer it and let them ask — a reviewer can always ask a question, and the
investigation can go in a reply where it does not weigh down the summary.

| Don't | Do |
|---|---|
| `Four new tests, two of which fail without this change, one per guard: the one that re-renders with a fresh callback mid-animation fails with "Received number of calls: 2", and…` | `Four new tests cover both guards.` |
| `blur = useCallback(…, [inputTextMetadata]) → onSubmit → animationCallback → effect re-runs → …` | `Pressing the button blurs the input, which changes the callback the animation holds.` |
| A bullet per file, each explaining its mechanism, and a paragraph on why `@property` isn't used | `#a-page fills the window while the bar is off screen, and its edge follows the bar's published timing.` |

## Why

Verbosity reads as uncertainty, and detail that only made sense while the work was happening dates
badly — see [[no-historical-artifacts]]. The user is accountable for what their name is on, so
they decide what it says.
