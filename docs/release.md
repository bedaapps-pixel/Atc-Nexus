# The server, publishing, backup, the way back

First the page of the release, in the owner's language, as Hadi's `release.md` asks for it. It says plainly what is still missing before Nexus is released by itself with nothing left to try. After it, in English, how each part works.

## التجربة والنشر: Nexus

**الخلاصة:** نص الطريق. Nexus الجديد شغال على الموقع من يوم 24 ديسمبر 2026، حوالي 12:08 بتوقيت جرينتش، وأي دمج في `main` ينجح في الاختبارات بينزل على الموقع لوحده. لسه: أول نشر تلقائي ما اتجربش، والتأكد من الموقع بعد النشر محتاج كلود يشتغل من السيرفر نفسه، لأن جهازه المؤقت ممنوع يفتح الموقع.

اتكتبت يوم 24 ديسمبر 2026، من الكود ومن بصّة على السيرفر، واتعدلت نفس اليوم بعد التركيب من تقرير المحادثة اللي ركّبته. واتقارنت بقالب النشر الرسمي في هادي 0.17.1.

**النشر بيمشي إزاي دلوقتي:** تلقائي بشروط بيدا: نسخة مؤقتة تتفتح وتتجرب، والاختبارات كلها تنجح، ومراجع تاني يراجع، وبعد النشر الموقع يتبصّ عليه وتكون فيه نسخة نرجعلها. لو شرط منهم ما اتعملش، مفيش دمج. وكل دمج دلوقتي نشر فعلي على الموقع، حتى دمج الأوراق.

### الوضع النهارده

- **بيستخدمه مين:** مخطط واحد في الأول، حسب مواصفات النسخة الجديدة.
- **ساعات الهدوء:** مش معروفة. السجل المتاح بيغطي حوالي يوم واحد بس، وأكتر حركة فيه كانت من 11 الصبح لـ 2 الضهر بتوقيت الرياض. اللي يحددها بيدا.
- **مكان التطبيق والبيانات:** سيرفر بيدا على Hostinger، والبيانات في قاعدة بيانات على نفس السيرفر. اللي شغال دلوقتي هو Nexus الجديد (نسخة `bf087cd`)، والقديم (`a4b1f0f`) شغال جنبه ببياناته ومن غير عنوان، للرجوع.
- **المستودع:** خاص.
- **التعديل بيوصل للمصنع إزاي:** الدمج بيشغّل الاختبارات (حوالي 3 دقايق ونص)، وبعدها يحرّك فرع `live`، والسيرفر بيبص عليه كل دقيقة وينزّل الجديد لوحده. أول مرة لسه ما حصلتش، ووقت البناء على السيرفر ما اتقاسش. وقت تبديل النسخة ممكن الموقع يقطع ثواني، أو القديم يرد لحظات.
- **المكتوب في تعليمات التطبيق عن الدمج والنشر:** اتعدل لقرار بيدا يوم 24 ديسمبر: النشر تلقائي بشروطه، وتركيب النسخة الجديدة مكان القديمة تم بكلمته.

### كلود بيفتحه ويجربه إزاي

| البند | الإجابة |
|---|---|
| النسخة المؤقتة بتشتغل فين، وبأنهي أمر | على جهاز كلود المؤقت. بـ Docker الأمر `scripts/try.sh`. ومن غير Docker بقاعدة بيانات محلية، ودي اتجربت النهارده واشتغلت |
| قاعدة بياناتها | لوحدها، فاضية وبتتعمل من جديد كل مرة |
| البيانات اللي فيها | ملفات أودو متألفة: عينة صغيرة، وعينة 1,200 خامة بأسماء طويلة |
| اتأكدنا إزاي إنها مش واصلة لبيانات المصنع | قاعدة البيانات كانت على عنوان محلي ومفاتيحها للتجربة بس، وجهاز كلود أصلًا ممنوع يوصل لعنوان الموقع. القالب بيطلب كمان كتابة سطر والتأكد إنه مش في الموقع، ودي ما اتعملتش لأن كلود ما يقدرش يفتح الموقع |
| نسخ المعاينة اللي الاستضافة بتعملها بتقرا بيانات مين | مفيش نسخ معاينة |
| حساب لكل نوع مستخدم | فيه نوعين: بيشوف بس، وبيشوف وينشر الخطة. في المتصفح اتجرب حساب النشر، وحساب المشاهدة عليه اختبارات آلية |
| الرسايل والمواعيد والربط بأنظمة تانية | مفيش رسايل ولا ربط مباشر. أودو بيدخل بملفات بس، ومفيش كتابة عليه |
| أهم المهام اللي بتتجرب كل مرة | الدخول، رفع الملفات ونشر الخطة، رفض ملفات غلط، الخامات الناقصة وسببها، البحث، تصدير الإكسيل، الموبايل، الفاتح والغامق. 10 تجارب في المتصفح، ونجحت كلها النهارده |
| كل الصفحات اتراجعت على قايمة ملاحظات هادي (S01 لـ S24)؟ | أيوه، يوم 24 ديسمبر على النسخة المؤقتة: 10 بنود متحققة و14 لأ. التفاصيل والتصليحات في مكتبة ملفات المشروع مش في المستودع: `release/nexus-readiness.md`، ولسه ما اتصلحش حاجة |
| اللي ما ينفعش يتجرب هنا | برنامج إكسيل نفسه، والسيرفر الحقيقي: الشهادة، إعادة التشغيل، والسرعة |

### الرجوع للنسخة اللي قبلها

- **لو النسخة الجديدة ما قامتش:** السيرفر بيرجّع اللي قبلها لوحده. ولو جداول البيانات اتغيرت بيرجّع معاها نسخة البيانات اللي اتاخدت قبل النشر بلحظة.
- **لو قامت وفيها غلط:** كلود يرجّع الكود بطلب دمج، ويقدر يعملها لوحده على جيت هاب. بأمر واحد من هادي، والفاحص ما بيطلبش فيه مراجعة ولا موافقة. بس لو الرجوع هيلغي صلاحية أو قاعدة أو مسح بيدا وافق عليه، أو أبعد من آخر كود مختلف كان شغال، كلود يسأل بيدا الأول. ولو الاختبارات اتأخرت والموقع عطلان، الدمج ممكن يكمّل من غيرها ويتكتب السبب، بس السيرفر ما بياخدش النسخة غير لما الاختبارات تنجح بعد الدمج. الاختبارات بتاخد حوالي 7 دقايق (مرة على الطلب ومرة بعد الدمج)، وبعدها البناء على السيرفر.
- **البيانات ما بترجعش مع الكود.** ولو الرجوع هيضيّع حاجة الناس سجلتها: ما نرجعش، ونقفل الجزء الغلطان لو ينفع، ونسأل بيدا في وقتها.
- **اتجربت قبل كده؟** على نسخ تجريبية أيوه: إرجاع السيرفر لوحده يوم 23 و24 ديسمبر ببديل لـ Docker، وأمر الرجوع الجديد يوم 24 ديسمبر ورجّع نفس الكود وساب السجلات. على السيرفر الحقيقي: الموقع رجع للقديم وبعدها للجديد يوم 24 ديسمبر. لكن الرجوع من نسخة جديدة لنسخة جديدة قبلها لسه ما اتجربش هناك.
- **النسخة القديمة بتشتغل بعد تغيير قاعدة البيانات؟** مش معروف. النظام بيعتمد على إرجاع البيانات مش على إن النسخة القديمة تتوافق معاها، فأي رفع اتعمل بعد النشر ممكن يضيع لو رجعنا بيها.

### بعد النشر

- **بنعرف منين إن الجديدة هي اللي شغالة:** عنوان الفحص في الموقع بيقول رقم النسخة وإن العامل الخلفي شغال. وجيت هاب مجهّز يسأله بعد كل نشر، بس الخطوة دي متخطّية لأن اسم الموقع مش متسجل عنده.
- **بنفتح إيه:** الخامات، تفاصيل خامة، والبيانات، من غير رفع ولا نشر خطة. ونبص على S03 وS04 وS06 وS13 وS20 بالصفوف الحقيقية.
- **بصّة تانية:** على سجل الأعطال بعد أول ساعات شغل فعلي، بتذكير يتعمل وقت النشر.
- **نشرة واحدة في المرة:** اللي بعدها ما تنزلش غير لما اللي قبلها تتشاف شغالة.
- **كلود يقدر يفتح النسخة الشغالة؟** من السيرفر أيوه، واتعملت يوم التركيب. من جهازه المؤقت لأ: العنوان مقفول عليه. ومفيش حساب مشاهدة ليه.
- **سجل الأعطال:** على السيرفر، وكلود يقدر يقراه من الوصول الحالي. النهارده في آخر 24 ساعة: صفر أعطال. السجل بيتمسح لما الحاوية تتعمل من جديد.
- **اللي يتحسب عطل ونرجع بسببه:** الموقع ما بيفتحش، الدخول أو رفع الملفات أو نشر الخطة ما بيكملش، رقم غلط، سطر ضاع أو اتكرر، أو أعطال جديدة في السجل.

### الناقص

| الناقص | الحل | تكلفة، مرة أو في الشهر (المصدر والتاريخ) | مطلوب إيه من بيدا، وفين |
|---|---|---|---|
| أول نشر تلقائي ما اتجربش | أول دمج جاي يتابعه كلود لحد ما الموقع يقول رقم النسخة الجديدة | مفيش | مفيش |
| كلود ما يقدرش يفتح الموقع من جهازه المؤقت بعد النشر، من السيرفر بس | السماح لعنوان الموقع في إعدادات بيئة كلود، وحساب مشاهدة بس | مفيش | السماح بالعنوان من إعدادات البيئة، والموافقة على الحساب في محادثة المشروع |
| جيت هاب مش بيسأل الموقع بعد النشر | تسجيل اسم الموقع في متغيرات المستودع `NEXUS_DOMAIN` | مفيش | يضيف الاسم `NEXUS_DOMAIN` وقيمته `nexus.bedaaps.tech` من [صفحة المتغيرات](https://github.com/bedaapps-pixel/Atc-Nexus/settings/variables/actions/new) |
| الذاكرة ضيقة: المتاح 3.3 جيجا من غير ذاكرة احتياطية، والنسخة الجديدة حدها الأقصى 3 جيجا والقديمة شغالة جنبها | ذاكرة احتياطية 4 جيجا من الديسك (فاضي 69 جيجا) | مفيش | موافقته في محادثة المشروع |
| ما اتأكدناش إن النسخة القديمة بتشتغل على قاعدة البيانات بعد تعديلها، والقالب بيوقف النشر التلقائي بسببها | أي تعديل يغيّر قاعدة البيانات تتجرب معاه النسخة اللي قبله على نسخة مليانة | مفيش | مفيش |
| الرجوع بين نسختين جداد ما اتجربش على السيرفر. الرجوع للقديم اتجرب | يتجرب مع أول تعديلين صغيرين | مفيش | مفيش |
| ما اتأكدناش بسطر مكتوب إن النسخة المؤقتة مفصولة عن المصنع | يتعمل أول ما كلود يقدر يفتح الموقع | مفيش | نفس السماح بالعنوان |
| النسخ الاحتياطية على نفس السيرفر بس، ولو ضاع تضيع معاه | نسخة ونسخة من المفتاح في مكان تاني | مش معروفة، حسب المكان | يختار المكان |
| 14 بند من قايمة S01 لـ S24 مش متحققين | التصليحات بترتيبها في نفس الملف | مفيش | مفيش |
| الفاحص بيبلّغ وما بيمنعش | قفل فرع النشر من جيت هاب، ومحتاج خطة مدفوعة | خطة Team بـ 4 دولار للمستخدم في الشهر (صفحة أسعار جيت هاب، نسخة 6 ديسمبر 2026). سعر Pro مش مكتوب فيها | اختياري. من غيره الدمج بأمر الفاحص بس |

### محتاج موافقة

كل سطر لوحده، ومفيش تنفيذ قبلها:

- **تكلفة جديدة:** مفيش إلا لو بيدا اختار مكان مدفوع للنسخ الاحتياطية أو خطة جيت هاب.
- **حساب جديد:** كلود يشوف بيانات Nexus على الموقع، من غير رفع ولا نشر.
- **عنوان مسموح:** جهاز كلود يوصل لموقع Nexus.
- **ذاكرة احتياطية:** 4 جيجا على السيرفر.

The owner said yes to piece 1 on 24 December 2026, 07:06: “انشر نكسوس”.

## How a version comes to the server

1. A merge into `main` starts the checks (`.github/workflows/ci.yml`).
2. When all have passed, the branch `live` moves to that commit.
3. The server looks at `live` every minute (`scripts/follow.sh`). A new one is built, the data is backed up, the version is started, and both the application and the worker have to say that they are well (`scripts/release.sh`).
4. When it is not well, the version before it comes back by itself, and the data of a moment before with it if the tables had changed. The bad one is not tried again; a newer one is.
5. The check `live` on GitHub is green only when the site answers with the new version.

**So since 24 December 2026, about 12:08 UTC:** the new Nexus (`bf087cd`) answers at the address and the server follows `live`. The first release by itself has not been seen yet. The old Nexus still runs beside it, without the address. The check `live` is green without having asked the site until the variable `NEXUS_DOMAIN` is set.

**A merge into `main` is the release.** The owner decided on 24 December 2026 that a finished piece is published without waiting for him, under the conditions in `hadi.md`; he looks at the live site. One of the conditions is that the live site is looked at after the release: Claude can do that from the server, not from its cloud environment. Whoever merges sees to it first that this look is possible. This is a rule and not a lock: GitHub does not offer protected branches for a private repository on the present plan, so whoever may write to the repository could also move `live`. Who may: the owner, and the sessions he gave the repository to.

A release may be cut off anywhere, by a restart or a full disk. A note stands in `.git/nexus-begun` until it is done, and the next minute goes on from there; after the third try the version before comes back.

Nothing reaches into the server: it asks, with a key that can only read this one repository. The plan spoke of a key that starts the release from outside; this does the same without a door.

## The gates before a merge

From the day `.github/hadi-gate.mjs` (Hadi 0.17.1; the way it came in and was renewed: `docs/line/`) is on `main`, every change to the code belongs to a piece of work in `docs/line/`, and the check `hadi-gate` says on its pull request what is still missing: a station that is open, a task that was not reviewed, code that changed after its review, or a yes of the owner for one of the five things that wait for it. Papers alone (`docs/`, `.md`) pass without a piece, except an agreed rule in `system.md` that changed. How each step is told: `gates.md` of Hadi's skill, and the first lines of the file itself.

- **Merge with `node .github/hadi-gate.mjs merge NUMBER` and in no other way.** It judges once more, looks at every other check on that very version, and only then merges. It cannot know whether the change was opened and tried in a temporary copy, nor whether the site is well afterwards: whoever merges sees to both. It refuses while `calculation-and-server`, `pages` or `whole` never ran on that very version, was skipped or is not green: they are named in `.github/hadi-gate.json` (`--checks`, since Hadi 0.17.1). `ci.yml` runs on `main` and on branches named `claude/…`, so work stands on such a branch. When one of the three gets another name in `ci.yml`, or a new one comes, `init --checks` says it anew, with the owner's yes.
- **It is no lock.** GitHub offers none here, as said above. The merge button and a direct push to `main` still work, and `live` still moves when the checks of `ci.yml` pass, since it does not ask `hadi-gate`. The run on `main` then turns red and says what went past, after the fact.
- The owner's yes counts from the GitHub name in `.github/hadi-gate.json`, `muhamedbeda10-sudo`, written by hand on the pull request. For a cost or a changed calculation his yes in the conversation is enough, noted with `agree` in his own words.
- **To go back a version** the check asks for no piece, no review and no yes, since Hadi 0.17.0. `git fetch origin`, a new branch named `claude/…` from `origin/main`, `node .github/hadi-gate.mjs back VERSION`, commit, `check`, push, a pull request, and `merge` when `calculation-and-server`, `pages` and `whole` are there and green on it. VERSION is a commit that ran on the server: `/api/health` on the site names the one that runs, and so does `NEXUS_VERSION` in the server's `.env`; `docker image ls nexus` there still has the one before it, beside the one that runs and any that did not start. Without the server, `git log --first-parent --oneline origin/main -- . ':!docs' ':!*.md' ':!.github'` lists the commits that changed the application, newest first. Not each of them ran: take the newest one below the broken one whose check `live` on GitHub is green, and not one that `main` went back from. When `back` leaves nothing to commit, that code is what `main` has already: take the next one, and pass over what `back` then says about a piece. The first version of the new Nexus on the server has none before it: its way back is the old Nexus, below. The first one of the new Nexus there is bf087cd, since 24 December 2026. “It is not here” in a shallow copy of the repository: `git fetch --unshallow origin`. The check takes any earlier commit of `main`, also one in between that never ran or whose checks were red, but not one that `main` went back from already. The code is as it was; the papers stay, so `system.md` may say a newer rule than the code follows until it is put right. The data does not go back with the code. When the broken version changed the tables, the older code meets the new ones, and that was not tried: try it on a copy first, or ask the owner about `scripts/restore.sh`, which loses what was recorded since.
- **The check does not ask, whoever goes back does.** The owner is asked first, also while the site is broken, when going back takes back a permission, an agreed rule or a deletion they said yes to, when it would lose what people recorded, or when it goes further than the code that ran just before. Any other way back needs no word.
- **Never to the old Nexus this way.** Its `ci.yml` has other checks and no `live`, so nothing would reach the server. Commits before 68461fa have no `live` either. The way back to the old one is `scripts/server/first-day.sh back`, and the owner is asked first.
- **When the three checks did not run on a going back, or not to their end,** `merge` refuses and says how to go on: `merge NUMBER --unchecked "what is broken"`. It is for going back alone; one of the three that failed still holds it. Here it wins less than it seems: `live` moves only when the three have passed on `main`, so with GitHub Actions down nothing reaches the server this way either. Then the only quick way is the old Nexus, while it still stands, and the owner is asked. It is for a site that is broken while the checks of the branch are late, and the message to the owner says that it was used.
- **Not the button “Revert” of GitHub:** its branch is called `revert-…`, where `ci.yml` does not run, so `merge` refuses it. `--unchecked` would let it through, but do not use it here: use `back`. The button also takes back the log and the agreed rules, and later GitHub may refuse it for a conflict in a file of the record.
- **What it asks since 0.17.0:** in a piece that changes a page the remarks S01 to S24 of Hadi's checklist are rows, answered with a picture, a place that opens or a measure; since a merge is the release here, “not seen” is refused for them, for the asks and for the pages. A task of a batch that is not finished says what keeps it out of sight, or waits for the whole batch. The plan of large work waits for the owner's own yes, also under the standing rule. A short change says of each ask that lands in it what was done and seen, in the notes of `pass 7` and `pass 8`.
- **What it does not see:** data deleted or permissions changed in a Django migration, since it reads only `.sql` files for that. Whoever writes such a migration says it with `decide delete` or `decide permission`.
- To take the gates out again: a short piece on a branch named `claude/…`, `decide permission "hadi-gate is taken out: why"`, `start 6`, and the commit that removes `.github/hadi-gate.mjs`, `.github/hadi-gate.json` and `.github/workflows/hadi-gate.yml`. The application's own copy is gone by then, so `pass 6`, stations 7 and 8 and `merge` are said with the check of the Hadi folder, 0.17.1 or newer, or with a copy put aside before. The owner's yes by hand on the pull request, as for any change to the gates.
- The gates came in with pull request 33. From the next one on, 34, everything goes in with `merge`.

## Installing it, once

On the server, as root, in a folder of its own. The Nexus before this one in `/opt/atc-nexus` is only read: nothing in it is pulled, stopped, changed or removed.

1. `ssh-keygen -t ed25519 -N '' -f /root/.ssh/nexus_read -C 'nexus: reads its repository'`. The **public** part goes to the repository, Settings, Deploy keys, without write access. The private part never leaves the server.
2. `GIT_SSH_COMMAND='ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes' git clone -b live git@github.com:bedaapps-pixel/Atc-Nexus.git /opt/nexus`, then `git -C /opt/nexus config core.sshCommand 'ssh -i /root/.ssh/nexus_read -o IdentitiesOnly=yes'`. The branch `live` is there after the first merge into `main` has passed its checks.
3. A backup of the old one, with its own `scripts/backup.sh`.
4. In `/opt/nexus`: `scripts/server/first-day.sh beside`. Makes the settings and the backup key, starts the first version where only the server reaches it (`127.0.0.1:8010`), and takes over the owner's account with the password it has. Nobody sees it.
5. `scripts/server/first-day.sh plan`. The files of the plan that the old one uses, uploaded and published by an account of its own, `setup`, which is closed again. Prints the figures.
6. `scripts/server/first-day.sh switch`. The new one takes the address, gives it back once, and takes it again. At each step the site itself is asked who answers. When something does not, the old one stays.
7. `scripts/server/first-day.sh look`. Signs in at the address, opens the materials and their Excel, and prints the figures again.
8. `scripts/server/install.sh`: the two clocks, for new versions and for the backup of the night. `--take-away` removes them.
9. In the repository, the variable `NEXUS_DOMAIN`, so that the check `live` asks the site. Without it that check is green when the version was sent.

Steps 4 to 7 were played once on another machine, on 24 December: the old Nexus as it stands on `main` before the merge, with the plant's files of 16 December, behind a Traefik 3.6. The old one came back, and the new one after it. The figures:

| | Rows | Mark |
|---|---|---|
| Materials on the page, six months | 1669, of them short 396 | `ba317585c163c9ee64639f47d5c01b7a` |
| material | 1669 | `b8228fda99edb63c85dca637a6a9dd34` |
| order | 9231 | `ebbee50168d2f6d0d64d445f25d34243` |
| need | 112841 | `182f2528feb1d76ce7324f19333a3b32` |
| receipt | 1486 | `3ad1c595c2093f816fb7bb4cb456a39f` |
| take | 25055 | `a51661681a63a4a05ab7aa90c4247253` |
| finding | 1647 | `14668ef11f928a028ed9916959acab14` |

The same marks on the server mean the same figures, to the last one. Its Excel of the short materials had no other cell than the one the owner was given on 23 December. With other files in the old one the marks are others, and that is no fault.

Look at before: that Traefik's network is called `coolify` and its resolver `letsencrypt`; that Traefik does not trust `X-Forwarded-For` from anywhere, because the count of wrong passwords goes by that address; that there is room on the disk for two images; how long Traefik lets a request take to arrive (`respondingTimeouts.readTimeout` of its entry point, 60 seconds when nothing is said): five files of 31 MB need 21 Mbit/s for that.

## Beside the old Nexus, and in its place

While the old one runs, the new one answers first (its rule has the higher priority). `scripts/server/first-day.sh back` gives the address to the old one, and `switch` brings the new one again; the data of both stays. To take the new one away altogether: `scripts/server/install.sh --take-away`, then `docker compose down`.

The old one is switched off when the owner says so, not by a release:

1. Its last backup, and the key that opens it, are copied off the server and opened there once.
2. `docker compose stop` in its folder. A few days like this; `docker compose start` brings it back.
3. Removing it, with its data, needs his own yes, typed in the conversation of the Nexus project.

## The backups stand on the same server

Every night, and before every release and restore: the data, and beside it the settings with their secrets (`….env.gpg`), both locked with the key. Fourteen days are kept. **A lost server loses them all.** Two things have to be done outside it, and neither is done yet: a copy of the key, and a copy of the backups now and then on another machine. Where to, is the owner's choice; it may cost money, so it is asked and not assumed.

To open one: `gpg --batch --pinentry-mode loopback --passphrase-file backup.key -d FILE`.

## Every day

| What | How |
|---|---|
| Is it well? | `https://nexus.bedaaps.tech/api/health`: the version, and whether the worker was seen |
| What went wrong with a release? | It did not start: `.git/nexus-release.log`. It was not built: `journalctl -u nexus-follow` |
| The cause was outside the version (no room, no key) and is put right | `scripts/release.sh` by hand: the clock does not try the same version again |
| No room | A release needs 4 GB and changes nothing without them. Images of old versions go by themselves; what Docker keeps of every build is shared with the plant's other applications, so it is cleared by whoever looks after the server: `docker builder prune --filter until=168h` |
| A backup now | `scripts/backup.sh`, prints where it is |
| Bring one back | `scripts/restore.sh FILE --yes`. What is there now is backed up first |
| Go back a version | `node .github/hadi-gate.mjs back VERSION` on a branch of its own, and merge it. It comes like any other version: “The gates before a merge” |
| The old one is wanted back at once | `scripts/server/install.sh --take-away; scripts/server/first-day.sh back` |
| An account | `account NAME --full-name "…" [--may-publish]`, a temporary password on the input; `--close` |

## Tried, and not

Tried: the image started, used, backed up, spoilt and restored in the checks; the releases that go wrong, and one that is cut off at each of its steps, played with a stand-in for docker (`scripts/try-release.sh`); requests that are too large, cut off or stop half way (`scripts/try-limits.sh`), and the lines of `compose.traefik.yaml` once by hand behind a Traefik 3.6. **Not tried yet:** any of it on the plant's server.

Open: a flood from many addresses at once is stopped by neither Nexus nor these lines. While one address floods the sign-in, Traefik lets one try a second through for everybody there, and the page then says that Nexus does not answer.
