# Using the office

English | [繁體中文](../zh/usage.md)

The web interface speaks Traditional Chinese and English. It follows your browser's language by default; change it with the language menu (the globe) in the top bar or on the sign-in page — the choice is kept in this browser. Below, buttons and statuses are named in Chinese as they appear in the Chinese interface.

## Hiring (新增員工)

Click **＋ 新增員工** in the top bar, or the empty desk at the end of the office grid. A new employee needs:

| Field | |
| - | - |
| 名字 (name) | Shown on the desk, 1–40 characters. |
| 資料夾名稱 (folder) | The folder `~/office/<folder>` the employee works in, and their id. Lowercase letters, digits and `-`, starting with a letter or digit, at most 40. Typing a Latin name suggests one. |
| 權限 (permission mode) | How much the employee may do without asking you. |

| Permission mode | claude's mode | Meaning |
| - | - | - |
| 每次詢問 | `manual` | Every action is asked first. |
| 自動改檔案 | `acceptEdits` | File edits go through; running commands is asked. |
| 只規劃 | `plan` | Only proposes a plan, changes nothing. |

`bypassPermissions` is never offered.

**建立並開始上班** creates the folder, starts the employee's claude session and opens their seat. There is no job template: tell the employee what their role is in the terminal, or write it into their job description (see [Editing an employee](#editing-an-employee)).

The first time a session starts in a new folder, claude asks whether you trust it, and its default answer is *No, exit*. The office never answers for you: the seat shows a **等你確認** banner, and you choose *Yes, I trust this folder* in the terminal with the arrow keys and Enter.

## The office (辦公室)

The office page is a floor plan: every employee has a desk with their avatar, name, title, status and what they are doing. The avatar shows the status too — a raised hand and a red frame when they need you, a red screen on an error, a white screen when there is finished work you haven't looked at, typing while working, a cup of coffee when idle, an empty chair off duty. The last desk is empty: click it to hire.

Next to the floor plan:

- **等你處理** lists everything waiting for you, longest waiting first: permission requests you can answer right there (see [Quick approvals](#quick-approvals)), and other employees who need you, with **前往處理** to open their seat.
- **剛剛發生** is the activity log: hires, going on and off duty, finished work, errors, approvals, dismissals.

The page updates live: the backend pushes every change to the browser. If `office.maxActive` limits how many employees may work at once, the page shows `上班中 a / N`, and hiring or starting someone past the limit is disabled.

On a phone (narrow screens) the office page shows 等你處理 first, then a compact list of the team, then the activity log.

## The seat (員工座位)

Click a desk to sit at it. The middle of the seat is a live terminal attached to the employee's claude session: type, use the arrow keys and shortcuts, paste several lines at once. Several browser windows can show the same seat at once; they all see the same session.

- The terminal reconnects by itself after a network drop or a page reload.
- Closing the page only detaches from the session: the employee keeps working.
- The left column lists the team; the right column shows the employee's details, connection and management actions.

### Shells

Next to the **Claude** tab above the terminal you can open your own shells: **＋** opens one — your `$SHELL` in the employee's folder, for running commands yourself (`git status`, tests, looking at files) without going through claude. Open as many as you need, up to 10 per employee; they are numbered **Shell 1**, **Shell 2**, …

- Shells work whether or not the employee is on duty.
- They are separate from claude: going on or off duty, restarting and interrupting never touch them, and they do not count toward `office.maxActive`. Running `claude` inside one is an ordinary claude session that the office does not track.
- They keep running when you close the page or restart claufice. `exit` in a shell, or **×** on its tab, ends it; dismissing the employee ends them all.
- The mouse wheel scrolls back through the shell's output (the top right shows where you are, e.g. `[70/288]`); scroll back down to the bottom, or press `q`, to type again. To select text for copying, hold Shift while dragging (Option on a Mac).

### Files

The **Files** tab (next to **Claude**) is the employee's upload folder, `~/office/<folder>/upload`: what you hand the employee to work on. claude works in the employee's folder, so it can read everything there; just tell it, e.g. "look at upload/report.pdf".

- **Upload** single files, several files or a whole folder with the buttons, or drag them onto the list. Folders keep their structure (empty sub-folders come along when you drag a folder in; the folder button cannot see them). When names are taken you choose: overwrite them all, skip them, or cancel. One upload may be at most `office.maxUploadMB` (1 GiB by default).
- **Browse** folders, **download** files, **rename or move** (type the new path), **delete** (a folder goes with everything in it), and create folders.
- **Edit text files** right on the page: click one to open the editor, **Ctrl+S** / **⌘S** saves. Text files up to 1 MiB can be edited; others can be downloaded. If the file changed since you opened it (claude edited it, say), you choose between reloading it and saving yours anyway.
- Only `upload/` is shown or changed here; the rest of the employee's folder is left alone. Files work whether or not the employee is on duty; dismissing and rehiring move `upload/` with the folder.

## Statuses

| Status | When | Needs you |
| - | - | - |
| 工作中 | Working on your message or using a tool | |
| 等你批准 | claude asks permission for an action | ✓ |
| 有問題問你 | claude asks you a question (a picker in the terminal) | ✓ |
| 等你回答 | A tool asks you for input | ✓ |
| 等你確認 | First start in a new folder: the trust prompt | ✓ |
| 有事找你 | Any other claude notification | ✓ |
| 待查看 | Finished while you weren't looking at their terminal; opening the seat clears it | |
| 做完了 / 等你下一步 | Finished and waiting for your next message | |
| 出錯 | The last turn failed | ✓ |
| 意外結束 | claude ended without going off duty (crash, killed) | ✓ |
| 下班 | Off duty: no session | |

A status is always written out; its color only repeats it.

## Notifications

When an employee newly needs you (the ✓ rows above), the office tells you in every way it can:

- **In-page notice** at the bottom right, with **前往處理** to open their seat. Not shown while you are already at that seat.
- **Desktop notification**, when the office tab is in the background or you are on another page. Click it to open the seat. Turn desktop notifications on once from the bell (**開啟桌面通知**). Browsers only allow them on `https` or `localhost`: opened over `http://<LAN IP>` they are not available.
- **Tab title**: `(2) Claude Office` while two employees need you.
- **The bell** in the top bar lists who needs you, longest waiting first.
- **At the seat**, a banner above the terminal says what the employee is waiting for, and the terminal takes the keyboard so you can answer right away.

"Finished, waiting for your next message" and 待查看 do not notify.

## Quick approvals

When an employee asks permission for an action (run a command, edit a file, fetch a URL, ...), the request shows up in 等你處理 on the office page, in the bell and above the terminal at their seat, with the tool and what it would do (**完整內容** shows the full input). Click **允許** or **拒絕**; when denying you can add a reason, which claude reads. The same question is asked in the terminal at the same time, so you can also answer there; whichever answers first wins.

A request waits about ten minutes; after that it can only be answered in the terminal. Questions with several choices — claude asking you something (AskUserQuestion) or how to carry out a plan — are always answered in the terminal.

Employees who were already at work before you upgraded claufice need a restart (**重新啟動**) to get quick approvals.

## Managing an employee (管理)

The **管理** card at the seat:

| Action | What happens |
| - | - |
| 上班 | Starts the session again and resumes the same conversation. After a crash it reads 重新上班. |
| 中斷目前工作 | Sends Esc: the employee stops what it is doing; the session stays. |
| 重新啟動 | Goes off duty and on duty again, resuming the conversation (e.g. after editing the job description). |
| 下班 | Ends the session and keeps the conversation for next time. Takes up to about 6 seconds. |

Employees who were on duty are started again when claufice starts (for instance after a reboot, when it runs as a service).

### Editing an employee

**編輯** on the employee's details card changes their name, their title (shown on the desk) and their job description. The job description is the employee's `~/office/<folder>/CLAUDE.md`: standing instructions, rules and context that claude reads when a session starts — restart the employee to apply a change.

## Dismissing and rehiring (解僱、離職員工)

**解僱**, in the danger zone of the 管理 card, ends the session and moves the folder to `~/office/.former/<folder>-<date>-<time>`. Nothing is deleted. The dialog warns you if the employee is in the middle of something.

The **離職員工** page lists dismissed employees with their folder, dismissal date and size:

- **重新聘用** moves the folder back to `~/office/<folder>` and starts the employee again with the same conversation. It is not possible while another employee uses that folder name.
- **永久刪除** deletes the folder for good. Type the folder name to confirm. You can also delete claude's conversation history for that folder (`~/.claude/projects/…`); this is refused while another employee, current or former, used the same folder name, because they share it.
