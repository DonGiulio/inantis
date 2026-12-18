# Inantis

Inantis lets you review a coding agent's changes in your browser while it works. Browse Git diffs, explore files, and exchange comments with the agent without leaving your local repository.

![Reviewing changes and discussing a line with an agent](assets/screenshots/review.png)

## Installation

You need Node.js 22.13 or later, npm, and Git. From the repository you want to review, run:

```sh
npm exec --yes --package=git+https://github.com/DonGiulio/inantis.git -- inantis
```

Inantis opens in your browser. Press `Ctrl+C` to stop it.

### Agent plugins

- **Pi:** `pi install git:https://github.com/DonGiulio/inantis.git`
- **OMP:** `omp plugin marketplace add DonGiulio/inantis`, then `omp plugin install inantis@inantis`.
- **Claude Code:** `claude plugin marketplace add DonGiulio/inantis`, then `claude plugin install inantis@inantis`.
- **Codex:** `codex plugin marketplace add DonGiulio/inantis`, then install Inantis from the Plugins Directory, if available.

Restart your harness after installing or updating the plugin.

## Updating

If you run Inantis with `npm exec`, stop the running server and run the installation command again to fetch the current version.

To update an agent plugin:

```sh
# Pi
pi update git:https://github.com/DonGiulio/inantis.git

# OMP
omp plugin marketplace update inantis
omp plugin upgrade inantis@inantis

# Claude Code
claude plugin marketplace update inantis
claude plugin update inantis@inantis
```

For Codex, refresh the marketplace with `codex plugin marketplace upgrade inantis` and update the plugin through the Plugins Directory if supported. Restart your harness after updating.

## Use

1. By default, Inantis compares changes since the branch started, including uncommitted work. When a target branch is known or supplied, the comparison starts at its common ancestor with the current branch. Enter the target branch if it cannot be inferred. If the branch start is unavailable, Inantis shows local changes and a warning. You can also select another comparison or Git reference.
2. Select a file to review its diff. Collapsing a folder also collapses its diffs, including those in subfolders. Reopening it restores only the diffs that were open. Turn off **Collapse diffs too** to collapse folders in the sidebar alone. The tree nests subdirectories and combines folders that have no branches or files of their own; switch to the list for full paths. The list, diffs, and comment arrows follow the tree’s file order, with files before subfolders at each level. Drag the sidebar divider to adjust its width. In a narrow sidebar, long names scroll horizontally, counters stay on the right, and line-change statistics are hidden. Files with uncommitted changes are marked. Switch between unified and side-by-side views or open the full file for context.
3. Hover over a line number and select `+` to comment. Drag or Shift-click to select a range. Commented lines remain highlighted, including multiline ranges. Select **New general discussion** to comment without leaving the diff. General discussions appear above the files in **Changes** and first in **Discussions**, newest first.
4. Choose **Add to review** to save a draft or **Send now** to publish a comment. You can send an individual draft later; **Complete review** publishes all drafts.
5. The `comments` counter and arrows include only open discussions. Expanding a resolved thread lets you read it without adding it back to navigation. Reloading the page collapses resolved threads again; refreshing the diff with ↻ leaves them as you set them. As you scroll, the counter follows the open discussion nearest the center of the screen. If none are visible, ↑ goes to the closest open discussion above and ↓ to the closest below. Each file in the sidebar shows its open thread count; replies do not increase it. Click the gray count in parentheses to show or hide that file’s resolved discussions in the diff. Open **Discussions** to read the agent's replies and manage conversations.

Use the gutter arrow to fold a recognized code block, including multiline Ruby methods in `.rb` files. For any language, select code text across consecutive rows and choose **Collapse selection**. Click the hidden-line count to expand them again. In side-by-side view, both columns fold together. A changed file diff reopens manual folds.

Select code and use the **selection** arrows to visit matches, including those in folded blocks and collapsed files. Each jump opens the matching block and shows the file in the sidebar. The arrows and sidebar counts cover the loaded diff only. Expand omitted context to include it in the search.

Choose **Extended search** next to the selection arrows or under **Search code** to search the local repository, including unchanged files and untracked files that Git does not ignore. Select a filename to preview the full file with matches highlighted. Close the preview to return to the list with your checkboxes intact.

Use **Add to diff** in the preview or **Add selected to diff** in the list to show matches with three lines of expandable context on either side. Files already in the diff keep their changes. These excerpts are local to the current review: they survive automatic updates but disappear when you reload the page or change comparisons. Nothing is staged or written to the files.

![The discussions view with a reviewer comment and agent reply](assets/screenshots/discussions.png)

To tell open sessions apart, give each one a title and an optional Markdown description:

```sh
inantis --title 'MR !42: Expire invitation links' --description 'Invitations expire after **24 hours** to prevent reuse of old links.'
```

The title appears first in the browser tab, in the navigation bar, and above the diff. Expand **Description** to read a long description. Both options are independent and apply only to that server, even after reloading the page. Neither appears in the URL.

To set the target branch when starting Inantis, add `--base origin/main` to the command. The reference can also be a tag or commit.

Select **?** in the header for a guided tour. To start with the tour open, add `--tour` to the Inantis command.

## Tutorials

### Review a pull request locally

[Watch the pull request review tutorial](https://cdn.jsdelivr.net/gh/DonGiulio/inantis@main/assets/videos/review-pull-request.mp4).

1. Fetch the pull request's branch and check it out locally. For example, with the GitHub CLI, run `gh pr checkout 123` in the repository.
2. Start Inantis with `npm exec --yes --package=git+https://github.com/DonGiulio/inantis.git -- inantis --base origin/main`, replacing `origin/main` with the pull request's target branch.
3. Select files in the sidebar and review the diff. Open the full file when you need more context.
4. Add line or range comments, or start a general discussion. Save comments as drafts with **Add to review**, then publish them with **Complete review**.
5. Follow the conversations in **Discussions**. Inantis keeps the review local; it does not submit comments or approve the pull request on GitHub or GitLab.

### Monitor an agent building a feature

[Watch the agentic development tutorial](https://cdn.jsdelivr.net/gh/DonGiulio/inantis@main/assets/videos/monitor-agentic-development.mp4).

1. Install the plugin for your agent and restart the harness. Start a feature task in the repository; the agent can launch Inantis for the review.
2. Open the local review URL and select the target branch if Inantis cannot infer it. Keep the review open while the agent works: the diff updates as repository files change.
3. Inspect changed files and comment on lines or ranges that need attention. Use **Send now** for immediate feedback, or collect drafts and publish them with **Complete review**.
4. Check **Discussions** for the agent's replies and review the updated diff. Continue the conversation as needed; you decide when to close a discussion.

## How it works

Inantis runs locally and updates the review as repository files change. Drafts stay on your machine; published comments are made available to the agent in the repository. You decide when to close a discussion.

New comments on the current version of a file use nearby lines to follow edits. If the original code can’t be located reliably, the discussion shows its original snippet rather than highlighting an unrelated line. After verifying where the code moved, an agent can use `inantis comments move <thread-id> --path <file> --line <end>` (optionally `--start-line <start>`). This updates the location without changing the conversation or resolving it.

Inantis does not run an AI model or publish reviews to GitHub or GitLab. Accessing it from another machine requires port forwarding.

## Contributing

Issues and pull requests are welcome. To run the project locally:

```sh
npm install
npm run dev
```

Run `npm test` and `npm run build` before submitting a pull request.

To benchmark diff streaming, create a large repository with `scripts/diff-perf/create-bench-repo.sh` and run `node --import tsx scripts/diff-perf/bench-stream-diff.mts <repo>`. `verify-stream-against-git.mts <repo>` checks the streamed output against Git. See [docs/RUNBOOK.md](docs/RUNBOOK.md) for details.
