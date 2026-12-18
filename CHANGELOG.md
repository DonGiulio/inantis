# Changelog

## 0.1.9

- Start a general discussion without leaving the diff. New discussions appear above the files in **Changes** and at the top of **Discussions**, newest first. The comment arrows follow the same order.
- Inline comments now show the author, date, and thread actions together instead of repeating the file path. Multiline comments still show their line range.
- The new Inantis arrow logo appears in the review header and browser tab.

## 0.1.8

- Use **Extended search** to find selected text across the repository, preview full files, and add matching excerpts to the diff without modifying Git changes.
- The comment arrows now highlight the destination file in the sidebar and open its parent folders.
- Selection search includes folded code and collapsed files in the loaded diff. The arrows reveal each match and its sidebar path. File counts use the same results, excluding omitted context.

## 0.1.7

- Distinguish open reviews with `--title` in the browser tab, navigation bar, and page heading. Add context with `--description` in Markdown. The Inantis skill now supplies both when launching a review.

## 0.1.6

- Collapse a folder in the sidebar to collapse its diffs too. Reopening it restores only the diffs that were open. Turn off **Collapse diffs too** for sidebar-only folding.
- Count and navigate only open discussions. The comment arrows skip resolved threads even when you expand them to read them.
- Spot resolved discussions by their blue checkmark and highlighted line range. Open discussions stay purple where ranges overlap.
- Start with resolved threads collapsed after a page reload. Refreshing the diff with ↻ keeps manually expanded threads open.

## 0.1.5

- Follow the same file order in the sidebar tree, flat list, diffs, and comment navigation, even as new files arrive.
- Wrap long lines in one file without changing the other diffs.
- Fold Ruby blocks or collapse selected lines of code while reviewing changes.

## 0.1.4

- Skip untracked nested Git repositories instead of failing the diff with "Unexpected git numstat output".
- Load diffs faster: up to 8 files are read concurrently and still listed in order (about 5x faster on a 260-file repository).
- Read each file's patch and line counts with one Git call instead of two.
- See open threads per file and click the resolved count in parentheses to show or hide those conversations in the diff.
- Browse changed files in a compact directory tree. Click a folder icon to collapse or expand just that branch.
- Distinguish the two arrow controls by their labels: `comments` and `selection`.
- Click a resolved thread’s checkmark to expand it, then click the same checkmark to collapse it without moving the pointer.
- Keep Windows review sessions associated with the same repository when its path is written differently.
- Follow the video tutorials in the README to get started with reviews.

## 0.1.3

- Navigate between discussions and see comment counts beside changed files.
- Highlight the lines and ranges associated with discussions.
- Collapse resolved threads in the Discussions tab while keeping them expandable.
- Preserve the selected comparison when returning from a file or restoring the view.

## 0.1.2

- Show comparison source and base on separate horizontally scrollable rows.
- Show the current branch before the comparison reference, matching the direction of a merge request.
- Set the comparison target at startup with `--base`.
- Keep comparison controls aligned when branch names are long.
- Highlight changed characters within replacement lines in unified and side-by-side diffs.

## 0.1.1

- Compare branch changes from the common ancestor with the target branch, excluding target changes already merged into the current branch.

## 0.1.0

Initial release of Inantis.

- Review repository changes in the browser, including uncommitted work and changes since the branch started.
- Navigate unified and side-by-side diffs, explore files, and adjust the file sidebar.
- Comment on lines, ranges, or the review as a whole; save drafts or send feedback immediately.
- Exchange messages with coding agents and resolve discussions locally.
- Install integrations for Pi, OMP, Claude Code, and Codex.
