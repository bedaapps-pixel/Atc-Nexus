import { Mic, Square, Volume2, X } from "lucide-react";
import { Assistant, Button, type Turn } from "hadi-ui";
import { useEffect } from "react";

const SAID = "إيه اللي مأخر أوامر يناير، وأكلم مين الأول؟";
/** Sound as bars, louder in the middle of a word. */
const BARS = [6, 10, 18, 30, 22, 12, 8, 16, 34, 42, 30, 18, 10, 14, 26, 38, 46, 34, 20, 12, 8, 12, 22, 30, 18, 10, 6, 8, 14, 9];
export function Voice({ stage }: { stage: string }) {
  useEffect(() => {
    if (stage !== "check") return;
    const box = document.querySelector<HTMLTextAreaElement>(".hd-askbox textarea");
    if (!box) return;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, SAID);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    box.dir = "rtl";
  }, [stage]);
  const turns: Turn[] = stage !== "answer" ? [] : [
    { id: "1?", from: "person", text: SAID },
    { id: "1", from: "assistant", when: "2026-12-22T07:12:00Z", text: "أوامر يناير 44، منهم 15 جاهزين.\n\nأكتر خامة مأخراهم **طرف الكابل TERM-CUAL-630**، ومستنيها 6 أوامر.\n\nابدأ بـ **Meridian Electrical**: رد واحد منهم يفك 3 أوامر.", sources: [{ label: "Orders that start in January", href: "/orders", note: "44 orders" }, { label: "Meridian Electrical Components", href: "/procurement", note: "Files of 20 Dec 2026" }], body: <Button icon={<Volume2 />}>Read it aloud</Button> },
  ];
  return (
    <div className="vo" data-stage={stage}>
      <Assistant name="Ask AI" turns={turns} onSend={() => undefined} onClose={() => undefined} note={false} suggestions={stage === "answer" ? [] : ["What holds up the orders of January?", "Whom do I call first today?"]} />
      {stage !== "listen" && <button type="button" className="vo-mic" aria-label="Speak"><Mic /></button>}
      {stage === "check" && <p className="vo-say">Read it, put it right if needed, then send.</p>}
      {stage === "listen" && (
        <div className="vo-sheet" role="dialog" aria-label="Listening">
          <p dir="rtl" lang="ar">إيه اللي مأخر أوامر يناير، <span>وأكلم مين</span></p>
          <div className="vo-bars" aria-hidden>{BARS.map((h, i) => <i key={i} style={{ blockSize: h }} />)}</div>
          <div className="vo-does"><button type="button" aria-label="Throw it away"><X /></button><button type="button" className="vo-stop" aria-label="Finish"><Square /></button><span>0:04</span></div>
          <small>Arabic · English</small>
        </div>
      )}
    </div>
  );
}
