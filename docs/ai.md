# The assistant

“Ask AI” answers questions about the plan in use, from the figures of Nexus alone, and makes charts, reports, Excel, PDF and PowerPoint files. The owner said yes to it on 25 December 2026. It is closed for everybody until a Super Admin opens it for a person (right `assistant`).

## What it may do, and what it never does

| It does at once | It lays before the person, who presses | It never does |
|---|---|---|
| Looks up tables of the plan, compares it with the one before, works out a “what if” in memory | Gives a task, sets a report or an alert at an hour, keeps a view | Publishes, deletes, touches an account or a right |
| Draws charts and makes files, for whoever may take Excel files | Excludes a material from all of Nexus or brings it back, for whoever has the right `leave_out`. The card names the orders whose state changes; another plan or another list since then is refused | Writes to Odoo, or sends anything out of Nexus |
| Writes a message for a supplier, to copy. Puts, draws, moves and takes off the cards of the person's own dashboard, and changes how the reports look to that person or takes one off their list, where Undo takes it back | | Works out a figure by itself |

A person never gets more through it than their own rights allow, also in a report of every morning: it is asked again each time.

## The first step

An answer that shows something held, late or missing ends with “First step:” and a button that opens the message, the request or the rescue plan. Nexus chooses the step (`ahead/first.py`), never the provider: of an order the first step of its rescue plan, of a material or a supplier the first of its rows on Procurement, of the whole plan the answer that “This morning” begins with. Where there is none, the line is left out.

## Figures and names

- **The provider never writes a figure.** Each cell goes out as `a7=596.83` and comes back as `[[a7]]`; Nexus puts the figure in. An answer with a digit of its own is not shown: it is written again, twice at most (`ledger.py`).
- **Totals are worked out by Nexus**, and what must not be added up is refused with the reason (`query.py`).
- **Names stay here.** Material codes, order numbers, suppliers, purchase orders, transfers, SEC items and people go out as `M3` or `S1`, never with what they stand for. A sales line does not go out at all. What a person types is searched for the names of this plan, of the one before and of the accounts, whatever stands around them (`names.py`); a supplier or a person also by the first word or a part of the name.
- **What names a thing without naming a company goes out as it is**: the description of a material, its category, the product and group of an order, the country of a delivery. Without them nothing could be searched for or explained. A code or a name inside such words is hidden. The factory has to know this when it agrees (below).
- **What is typed and not known goes out as it was typed**: a name that is spelt otherwise than in the plan, a code of four digits or fewer (it reads like a quantity), a person without an account, a person whose whole name is an everyday word when it is typed in small letters (“mark”), and a part of a name that is an everyday word as well, such as “على” or “May”. An answer holds no link and no address, so nothing leads out of Nexus.
- A column, or a word of the panel of an order, that nobody has looked at yet is left out (`OPEN` in `tables.py`, `_OPEN` in `tools.py`): whoever adds one decides there whether it names somebody.
- What goes out besides: the words of the question, quantities, days, units, states, and which rows belong together. Nothing says whose plant it is or who asks.

Real data goes to the provider only after the factory has agreed to that in writing, to the descriptions above as well. Until then the key stays out of the server.

## A material that is excluded

It is not there for the assistant either (R042): no table, search, look at a thing or “what if” has it. Its code still goes out as a symbol when somebody types it. Answers, charts, alerts and what they told of from before say “an excluded material” in its place, or leave it out, as long as it is excluded; whoever types the code reads it. A file that was made before keeps what it held on its day. One that is made afterwards, also by a set-up that was kept before, does not name it. A conversation begins anew once the list has changed: the plan keeps its number then, and its figures are others.

## Chats

A person has as many as they like, each under a subject that the answer gives it. Tables `Talk` and `Ask`, addresses `/api/ai/talks…` (`talks.py`, `views.py`); on the page `AskTalks.tsx`, over the whole window or beside the page.

- **A chat stays 30 days after it was last used**, a pinned one until it is unpinned. It goes as a whole, never a question out of it. Its owner can rename it and delete it. Deleting is for good, and takes the answers that were shared along; files, reports, alerts and tasks made from it stay.
- **A chat knows what it was about.** The panel of an order, a material or a supplier lists the chats that spoke of it (“Asked about it”).
- **One answer can be shared**, never a chat, with whoever has the right `assistant`. They hear of it in their notices and see the question and the answer as they were, without files, proposals and steps. To take it back is one press, and the notice goes with it. It is seen only while the account of whoever shared it is open, and Activity says that an answer was shared, not which question. Whoever shares with somebody new two hundred times in an hour is told to wait.
- **An answer has one order**: the conclusion, two to four figures, a chart or a table, why, the first step, then what was made, and two or three questions that may come next. The rule stands in `prompt.py`; `partsOf` in `frontend/src/ai.ts` takes it apart, and what is not written so is shown as it came.
- Short or detailed is kept with the account and goes out with each question.

## My dashboard, by words

`my_dashboard` looks at what stands there and `change_dashboard` changes it (`boards.py`, by `team/dashboards.py`): put a card, draw it otherwise, let it show something else, rename it, to the top or the end, take it off, a slicer on or off. The owner agreed to the drawing on 25 December 2026: it happens at once, without a press, since the page is the person's own and Undo there takes it back, also when the page was opened only later: the last five states before a change of Ask AI are kept with it, until the person changes something by hand. It changes the page only when the question asks for it, and says when colleagues see it too.

- A card is a question of `query.py` with what is drawn of it, and never a figure. It is worked out once before it is put there, so none is put there that the page could not show.
- It goes to nobody else's dashboard, and the assistant cannot share one.
- The names on it go out as symbols, those of excluded materials not at all.

## Reports, by words

Asked to change a report, it does so step by step on the page, before the eyes of the person (T152). The owner agreed to the plan and the pictures on 26 December 2026: it may change every report and take it off the list, and nothing is deleted for good. `report_setup` says how a report stands, `change_report` changes it (`backend/ai/report_changes.py`).

| What it changes | Its limits |
|---|---|
| The name and the line of a report; which columns stand there, their heads and their order; the headings between the rows; the order of the rows; which rows | A column is one that the report has or can have; two heads are never the same |
| Up to four figures and four charts over the table | Worked out by `query.py` from the rows of the report, as in an answer. What cannot be added up is refused |
| Up to six rules that colour a row or a cell red, amber or green; bars in up to four columns | The limit of a rule is a number that the person said, 0, or the day of the files; else the person is asked. A full bar is the largest of its unit |
| Off the person's list, and back on it | Its rows stay on their page, and every colleague still has it |

- **What is kept says how a report looks, never a figure.** `team/my_reports.py` keeps it for each person, `ai/report_look.py` reads it over the rows whenever the report is opened, and the Excel file has the same look (`ai/report_excel.py`). What a later plan has no column for is left out; a figure or a chart over the table then says so. The column of a month is kept by its month and not by its place, so “hide December” never hides January.
- **It asks nothing of what never leaves Nexus.** A sales line, a row of the file and the sentences of Verify supply (`is_sent` in `tables.py`) can be shown, hidden, moved and named, and no condition, figure or chart looks into them: a refusal would tell what stands there.
- **No words of the provider stay in a set-up.** A condition holds a word that the report has; what is looked for in a text, and every title, is what the person typed, or English without any figure and without an address. What a set-up says is no source of an answer, whatever digits stand in it.
- **It is worked out as a whole before the first step begins**, on a copy, so that nothing begins that could not be shown to its end. The page sends no set-up: it says which step it has come to (`POST /api/ai/look`), and the server does what it laid down for that step itself.
- **One request is one Undo**, the last five of them. “Original” is the report as Nexus has it, and Undo brings the changes back. Undo, Original and Bring back need the right `read` alone, so whoever loses the assistant still has every way back.
- Only the person sees it, until a Super Admin shows it to everyone (below). Another window hears of a change when it asks the next time; a press in one that has not heard of it does nothing, and shows how things stand. A search or a file with rows that the report does not show any more is told the same.
- What a person hides, moves or sorts by hand is known to their browser alone, so the assistant does not know it, and says so.

### Built from nothing, and for everyone

Agreed in the same plan, and built after it (T153). A set of `ask_table` becomes a report of the person's own (`do: build`): one table, its rows as they are or put together, with the columns, conditions and order of the set. From then on it is changed like the others.

| What | Its limits |
|---|---|
| A report built from nothing, or one of their own that asks something else from now on | 30 on the list of a person. The page has its first 5,000 rows, and says of how many. A name that no other report has |
| Figures and charts that count the rows of another table | Over a report that was built. The name of that table stands under them, with the choices of the page that it does not have |
| Deleted and built anew in one request | What goes leaves the list last, so whoever stops the steps has at least one of them. One Undo takes back both |

- **What is kept is the question, never an answer** (`base`, read by `ai/report_new.py`). It is asked anew of every plan. A day of the files is kept as that, a limit is one that the person said, and the first few of a set are never taken for the whole.
- **Which rows it holds stands over them** (“Holds only: Days late above 30”), in the file too: whoever sees it was not there when it was asked for.
- **What stands over the first 5,000 rows counts all of them.** Of a choice among the first ones nobody can say what it leaves of the others, so there is no figure then, and it says why.
- **A choice on the page goes for another table only where it means the same**, such as a supplier or a category: the state of an order is not the state of a material. The others stand under the figure as not counted in.
- **A day that the person said stays that day**, and the day of the files moves with each plan.
- **No average of averages**, and none of the largest or smallest ones: it is counted from the rows of the table instead.
- **Nothing that was built is lost.** Undo of the building puts the report under “Removed” with its set-up. What somebody had changed for themselves they keep when it is taken back from everyone.
- **It is theirs alone.** Its address says to everybody else that it is not there, and not whose it is or what it is called. In Activity it has the name that everyone has it by, or is “A report of their own”, and a task about it has its name only when whoever gives it has the report.
- **Figures and charts over Requirements** are worked out after its table is there, of 20,000 rows at most, one such list at a time in the whole of Nexus. With more rows left each says that the report has to be filtered.
- **“For everyone” is a press of a Super Admin, and no step makes it.** It shows the report as they have it to whoever has none of their own in its place, `SharedReports` in `team/models.py`. So do “Off for everyone” and “Back for everyone” with the list. Each is asked for once more, takes the right `accounts`, and stands in Activity. “Only me” takes it back, by any Super Admin, and whoever showed it keeps it. When another Super Admin shows theirs in its place, the first one has their own again. A report that somebody else had built and that is not for everyone is seen by no Super Admin either.

## On the page

Asked to do something on a page, it carries the steps out there, before the eyes of the person. The owner said yes to it on 25 December 2026. The tool is `do_steps` (`backend/ai/steps.py`): a closed set of steps, ten at most. The server checks each and gives it its address and its words; what a page does not have is refused with what it does have, and what a page cannot filter by stands on the card. `frontend/src/run` plays them.

| It does at once | It fills in, and the person presses | There is no step for it |
|---|---|---|
| Opens a page, an order, a material, a supplier's message; filters, sorts, changes the months; takes the list as Excel; fills the screen with the table | Excludes a material, counts one again, gives a task, writes a reason | Publishing, deleting, accounts and rights, how Nexus counts, anything in Odoo, sending anything |

- **It goes where a press of the person would lead**: to the addresses of `addresses.ts`, and by the buttons that a page lends (`ring/offers.ts`). So each step has the person's own rights, asked of the server again, and no figure is worked out in another way.
- **No step presses a button that saves.** The form is the ordinary one. Views, alerts and reports at an hour are still laid before the person as a proposal. What a step changes at once is how a report looks to that person alone (above), and Undo takes it back.
- **It stops** at once with Stop or Esc, and the page stays as it is. A press on the page, or going to another one, pauses it until “Carry on”; it then goes back to the page of its step. Words that the person wrote in the form meanwhile stay. It stops by itself, and says why, when the plan in use changed, a page cannot be read or takes longer than 20 seconds, or something is not there. A step is ticked only for what the page really shows: rows that are still read again are waited for, and a file counts when it has arrived. In another tab of the browser it waits. A step that the screen has no way for, such as sorting on a phone, is passed over, and the card says so.
- **It never begins by itself twice**: the server keeps with the question that the steps began and how they ended (`POST /api/ai/ran`). In a window where the question was not asked, or while something is being written on the page, the card has a button instead.
- **The activity** says it was the person, with Ask AI, for a file that it took and for what was saved from a form that it had filled in (header `Nexus-Helped`). It is a remark of the page and gives no right.
- “Keep as a macro” puts the way into the ring of the person, with the file at its end (`do: excel` of a step). A macro keeps neither the order of the rows nor the full screen.
- Whoever adds a page, a filter or a column that sorts adds it to `PAGES` in `steps.py` too; a test holds its names and words against those of the pages.

## Slides for a meeting

A report can also be a PowerPoint file (`powerpoint` among its `files`), from the same set-up as Excel and PDF. A part has three fields more for its slide: `says`, the sentence over it; `points`, up to three beside a chart; `cards`, its rows as six cards. A sentence whose figure is none or zero that day is left out, and the title of the part stands there. “Planning meeting” is Nexus' own (`MEETING` in `backend/ai/reports.py`): what can start, what holds the most orders, whom to call, what to buy, and a last slide to be filled in there with who and until when. It knows nothing of an earlier meeting.

`backend/ai/paper_slides.py` writes the slides and `slide_frame.py` what is around them, without a library: python-pptx brings Pillow along, which had an open fault on 25 December 2026. The charts are PowerPoint's own, with their figures in a small workbook inside. Table `suppliers` of the assistant has the rows of Procurement by supplier, with how many orders one answer would free.

## What looks ahead

These parts are in `backend/ahead`. Only the reading of a reply asks the provider, and only that costs anything. None of them changes a state, a quantity or a day of the plan, or anything in Odoo.

- **This morning** (`morning.py`): three sentences above the first page.
- **Rescue plan** (`rescue.py`): the steps that bring one order to its day. A material is taken only from an order that waits for something else in any case, whose state gets no worse and whose day no later.
- **What looks odd** (`odd.py`): new files held against the plan in use before they are published. It warns and stops nobody. What is usual for orders that leave is known after five plans; until then it says how many left, without a judgement.
- **Their reply** (`replies.py`, `reading.py`, `said.py`): the reply goes out with its names masked, and what comes back is held against the words again before a person keeps it. A promise stands beside its delivery, and the plan counts with the files until these say so themselves.
- **Likely late** (`history.py`, `likely.py`): the worker reads each published plan once and keeps the days of every delivery line, since only the last ten plans are kept. A supplier's usual lateness is the middle one of the last 40 deliveries that can be dated, and needs ten. A line that left the files counts as delivered unless the files called it cancelled.

## Speaking

A Super Admin opens it under Settings, Ask AI (`voice` in `ai_setting`, `POST /api/ai/voice`); until then there is no microphone, and the pages are sent with `microphone=()`. The provider of the assistant takes no sound, so the browser itself turns speech into words, at its maker, with every name in it. The owner agreed to Google and Apple on 25 December 2026, so `recognition()` in `frontend/src/voice.ts` gives the microphone only to Chrome and to Safari; any other browser shows none. The words land in the box, and the person sends them. An answer is read aloud only by a voice that is on the device: one that is not would send the answer away.

## What it knows of Nexus itself

Whoever does not understand a page, a column, a state or a button can ask (tool `explain`, `handbook.py`). It answers from `backend/ai/handbook.json` alone, and says so when nothing stands there.

- **No second text.** The file is gathered from the words that the pages have (`frontend/src/words/handbook.ts`): what each page is for and what stands on it (`words/pages.ts`), columns and figures (`words/tells.ts`), states and actions, the rules, the steps of the guide. The reports are read from the server.
- **A new page does not go live unknown to it.** A page without an entry in `words/pages.ts` does not compile; a new file of words, or another word on a page, fails `handbook.test.ts` until the file is written anew: `WRITE_ANSWERS=1 npx vitest run src/handbook.test.ts` in `frontend`. A new button whose word stands in a file that is there already is not noticed by itself: whoever adds one writes its line in `words/pages.ts`.
- **It goes by the rights of the person**: of what the account may not do it says which right is needed, and not how it is done.
- **It leads there.** A page, a report or a topic of the guide stands in the answer as a link; its address comes from the file, never from the provider.
- It knows the page the person is on, also one below another, such as “Written twice?” or one report.

## Where it runs

A container of its own, `assistant` in `compose.yaml`, on the image of the application. It takes the questions from the database, three at a time, and makes the reports that somebody wants at an hour. The application only writes a question down and reads its answer.

- **It alone has the key.** It stands in `.env`, and no other container is told it. It is in no table, log or page.
- **Nexus is whole without it.** It stands behind a profile of compose, so no release waits for it or fails with it. `scripts/follow.sh` brings it to the version that runs, within a minute after the release (`scripts/assistant.sh`).
- **Without a key** nobody can ask, and the pages say why. Reports and alerts at an hour go on: they need no provider and cost nothing.
- It may use 1 GB of memory and one processor.

## The key

On the server, as root, in the folder Nexus stands in:

```
scripts/server/ai-key.sh             # asks for the key; what is pasted is not shown
scripts/server/ai-key.sh --remove    # takes it away
```

The key is tried first, which costs nothing. When it is not taken, nothing is changed. The application is not started again for it. The key is never sent in a chat or a mail, and never typed after the command: there it would stay in the history of the shell.

Put a limit at the provider as well, on its page “Limits”: that one holds even if Nexus counted wrong.

## Whether its answers are right

Once the key is in, on the server, as root, in the same folder:

```
scripts/server/try-answers.sh                      # every question three times, for 8 dollars at most
scripts/server/try-answers.sh --times 1 --most 3   # a first look
scripts/server/try-answers.sh --only "in reports" --times 1 --most 2.5   # what is asked of the page Reports
```

It makes up a plant in a database of its own, asks 142 questions whose answers are known, from the tables or from what Nexus says of itself, 32 of them traps, and says how many came right, how long they took, what they cost, and shows each answer that did not. The data of Nexus is neither read nor changed, the limit of the month does not count it, and the database is gone afterwards. What it writes holds nothing of the plant. At `--most` no further question is asked; the two that are under way then are still paid for. Of a wish about a report every step is carried out as the page does it, and what is looked at is how the report stands afterwards. Do it again after a change of the model or of `backend/ai/prompt.py`.

## What it costs

Counted from the prices of the provider on 25 December 2026, in `money.py`. For a million tokens:

| Model | Read | Written | Kept for the next question | Read again |
|---|---|---|---|---|
| `claude-sonnet-5-6`, the usual one | $2 | $10 | $2.50 | $0.10 |
| `claude-haiku-5-5` | $0.10 | $0.50 | $0.125 | $0.01 |

- The limit of the month, and how many questions a person has in a day, are set in Settings, Ask AI. At the limit nobody can ask until the next month or a higher limit.
- At $0.60 a question is told to answer with what it has, and at $1.00 it ends without an answer.
- A person can have 100 files made within a day; reports at an hour do not end at that.
- The handbook adds about 1,200 tokens to what is kept for every question, a hundredth of a cent each time, and a page of it 150 to 750 tokens to a question about Nexus. Such a question needs one look and costs about 1 cent, or about 3.5 cents when it is the first in a while.
- About 5.5 cents for a question is an estimate: it was never asked with a real key yet.
- Another model: `NEXUS_AI_MODEL` in `.env`, then `scripts/assistant.sh now`. One whose price is not known is refused.

## How long it is kept

Chats: 30 days after they were last used, a pinned one until it is unpinned. Files: 30 days. Then the assistant's container deletes them. Reports and alerts at an hour stay until their owner takes them away. What was spent stays, by day and person, without the words.

## When it does not answer

| The page says | Then |
|---|---|
| It is not set up yet | There is no key: “The key” above |
| It does not answer at the moment | `docker compose --profile assistant ps` and `docker compose --profile assistant logs --tail 50 assistant`. Then `scripts/assistant.sh now` |
| The provider does not take the key, or the balance is used up | Put it right at the provider. A new key: `scripts/server/ai-key.sh` |
| The limit of the month is reached | Settings, Ask AI |

To stop it altogether: `docker compose --profile assistant stop assistant` stops it for a minute only, as the clock starts it again. Take the key away instead, or the right from each person.

## Going back to a version from before it

Release 2 (`7059439`) cannot read three kinds of notice that this one writes: that a report is ready, an alert, and that the assistant was opened for somebody. Whoever has one would see no notices there. So when that version answers again, on the server:

```
docker compose exec -T db psql -U nexus -d nexus -c "delete from team_notice where kind in ('paper', 'alert') or (kind = 'rights' and detail->'given' ? 'assistant')"
docker rm -f nexus-assistant-1
```

Nothing hangs on a notice. The second line takes away the container, which that version does not know. Conversations, reports at an hour and the right stay in the database, and are there again with the next version that has the assistant. Versions from this one on leave out what only a later one knows.

The version before “On the page” (`1209231`) refuses a macro that takes a file, and the page sends all macros of a person at once. Whoever has one could then change nothing in their ring until it is deleted there. Nothing else hangs on it.
