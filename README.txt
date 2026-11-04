app.html includes its complete stylesheet and can replace the original app.html by itself.
Keep the existing bridge.js and calendar-input.js files at their current root paths.
Those integration files were not supplied and are not included in this package.

app.css is an exact copy of the stylesheet embedded in app.html.
To use a separate stylesheet, replace the application-styles style element with a link to app.css.
app-shell.css contains only the commented layout rules and is already included in app.css and app.html.

The menu follows the supplied inline to floating reference.
The menu starts expanded on page load.
The 230px teal sidebar displays white menu rows with Submit shift note first.
The expanded Submit shift note button centres the plus above its label within the same row height.
On wider screens, the page shifts beside the sidebar and remains usable.
On phones, the sidebar stays narrower than the viewport.
When collapsed, the shift note button and all four navigation icons remain accessible in the 96px desktop left rail.
Support and Funding uses a simple community book with three people on the cover.
Calendar uses two binding rings and four clear date squares.
Notes uses a simple notebook with two bindings and three writing lines.
Finances uses a simple wallet with one angled note and an outlined clasp.
All four menu icons are 40px and remain centred inside the existing buttons.
The menu uses related teal, blue-grey and sage tones that match the existing page palette.
The floating plus has a deep teal background, pale sage border and white glyph.
The expanded Submit shift note button uses the same colours, including a white label and plus.
The submit button changes size and shape immediately, with only a brief hover colour transition.
The submit shortcut stays in its menu row when collapsed at the top of the page.
It becomes the large bottom-left button as that row approaches the top of the viewport while scrolling.
With the menu expanded, it also becomes the same round, icon-only floating plus button at the bottom left.
Returning to the top restores the inline button. The reserved row keeps other icons from jumping.
The rail, its icons and the menu toggle scroll with the document. The submit shortcut is fixed only in its floating state.
All four icon links are present before application startup and persist across view changes.
Opening or closing the menu keeps the rail in view without restoring an earlier scroll position.
Clicking Submit shift note opens the existing shift note page.
The final form button retains responsibility for validation and saving.
The removed app name remains absent.

The canvas centers up to 1080px and adapts its rail and rows for small screens.
The original page arrangements are retained.
The four support cards stay in one row, and the calendar keeps its month grid.
Tables retain their rows and columns, including the Monthly tracker.
The desktop tracker grid uses square cells and has more width within the existing page layout.
Tracker key squares are 15px and labels are 12px.
Tracker colours use the page teal, blue and sage palette.
The key sits below Monthly tracker and spans the panel width.
The key uses three columns for shorter labels and two columns for longer labels below.
The bottom four labels remain in two rows, with their colour squares aligned to the first two columns above.
Labels stay on one line when they fit and wrap naturally when needed.
Very narrow trackers use one column.
Colour squares align with the first line of each label, and labels wrap at spaces.
On desktop, the grid fills the tracker block and the whole block aligns to the right.
On wide screens, Functionality and Support and Things worth noting use two thirds of the row.
The tracker uses the remaining width on the right, with both columns aligned at the top.
The desktop gap is 6px and the tracker uses 24px of the existing right padding.
This adds 28px to the previous tracker width while preserving the chart width.
An 8px right gutter remains inside the 1080px canvas.
The Functionality and Support graph is 340px tall on desktop.
Its heading matches Monthly tracker in typography, colour, top spacing and divider line.
Desktop widths and text wrapping fit the space available beside the menu.
Charts scale within their original panels.
The mobile page layouts retain their original breakpoints.
The invoice table now has a Date heading matching its existing date cells.
The toggle exposes aria-expanded, and each collapsed icon retains its accessible name.
The page remains accessible while the sidebar is expanded.
Keyboard focus rings, Escape dismissal and reduced motion are included.
Native modal dialogs temporarily host the same shortcut so it stays accessible above their backdrop.

Appointments dated today or later are borderless in the month grid and date detail panel, including their category labels.
Appointments on past dates retain their existing border styling.

The HTML structure, unique IDs, stylesheet parity and JavaScript syntax checks passed.
Menu state, inline and floating scroll states, modal state, accessible link markup, submit page routing and the existing saving guard passed targeted checks.
Appointment classification and past appointment styling checks passed.
Browser rendering could not be verified because a usable browser download was unavailable.
Notes displays Standby caller, days load so very slowly... during initial loading, refresh and month loading.
The Notes support dropdown merges built-in categories with matching loaded tags, so Domestic support appears once.
That option includes matching tags, older Daily support tags and existing text-based matches without changing saved records.
Clicking a support tag selects the same checkbox in the dropdown.
Duplicate option rendering, tag and text matching, shared selection, other filters and all-month filtering passed targeted checks.
The message clears when loading finishes or fails.
The live connection and submissions were not tested.
Submission now waits and retries explicit busy responses up to three times, after 2, 4 and 8 seconds.
Every automatic attempt uses the same captured fields and submission identifier.
Other errors are shown immediately without automatic retries, and the draft and identifier remain available for a manual retry.
If all busy retries fail, the form becomes editable again and retains the draft.
A confirmed save is never retried because of a follow-up processing warning.
Busy retries, duplicate-click guards, unchanged payloads, retry limits, error recovery and success handling passed simulated checks.
This update handles temporary busy responses in the app. The current server script and a live save were not verified.


Suggested next design changes, not included in this update.
On Notes, keep selected note tags above the filters and give the note reader more space on phones.
On the note form, show the generated note for review before submission.
