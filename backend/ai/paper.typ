// A file of the assistant on paper: the first page says what matters, and the parts follow it. All that stands in it
// comes from paper_pdf.py as data: no word of a file or of the provider is ever read as a sign of this language.
#let of = json("paper.json")
#let ink = rgb(of.looks.INK)
#let soft = rgb(of.looks.MUTED)
#let brand = rgb(of.looks.BRAND)
#let deep = rgb(of.looks.DEEP)
#let hair = 0.5pt + rgb(of.looks.LINE)
#let side = 16mm
#let above-page = 25mm
#let close = sys.inputs.at("close", default: "n") == "y"
#let high-page = if of.wide { 210mm } else { 297mm }
// A name that a person gave can be Arabic: it is read from its own side, and stands where every other one does.
#let words(said, ..look) = text(dir: if said.rtl { rtl } else { ltr }, lang: if said.rtl { "ar" } else { "en" }, ..look, said.text)
#let named(tone) = grid(columns: 2, gutter: 6pt, align: horizon, image("mark.svg", height: tone.mark), words(of.title, size: tone.size, weight: 600))

#set document(title: of.title.text, author: "Nexus", date: none)
#set text(font: ("Archivo", "Archivo Ext", "IBM Plex Sans Arabic"), size: 9.5pt, fill: ink)
#set par(leading: 0.55em)
#set page(
  paper: "a4",
  flipped: of.wide,
  margin: (x: side, top: above-page, bottom: 17mm),
  header: context if counter(page).get().first() > 1 {
    grid(columns: (1fr, auto), align: horizon, named((mark: 14pt, size: 9pt)), text(8.5pt, soft, of.day))
  },
  footer: context text(8pt, soft)[#of.made #h(1fr) #counter(page).display() of #counter(page).final().first()],
)

// ------------------------------------------------------------- charts

#let key(x) = box[#box(circle(radius: 3.6pt, fill: rgb(x.colour)))#h(4pt)#text(8.5pt, x.name)]
#let keys(x) = if x.keys.len() > 1 { block(above: 9pt, below: 0pt, x.keys.map(key).join(h(13pt))) }

// Every length is a share of the plot, worked out before (0 at the foot, 1 at the top).
#let standing(x, high) = layout(size => {
  let left = x.room * 1pt
  let wide = size.width - left - 4pt
  let slot = wide / x.labels.len()
  let up(share) = (1 - share) * high
  let at(i) = left + slot * (i + 0.5)
  // The names go onto as many lines as the longest of them needs.
  let named = calc.max(..x.labels.map(l => measure(box(width: slot, words(l, size: 8pt))).height))
  box(width: 100%, height: high + 12pt + named, {
    for t in x.ticks {
      place(dx: left, dy: up(t.at), line(length: wide, stroke: if t.zero { 0.8pt + soft } else { hair }))
      place(dx: 0pt, dy: up(t.at) - 4pt, box(width: left - 6pt, align(right, text(8pt, soft, t.text))))
    }
    for a in x.areas {
      let top = a.high.enumerate().map(((i, y)) => (at(i), up(y)))
      let low = a.low.enumerate().map(((i, y)) => (at(i), up(y))).rev()
      place(polygon(fill: rgb(a.colour), stroke: 0.8pt + white, ..top, ..low))
    }
    for m in x.bars {
      let width = calc.min(slot * if m.of == 1 { 0.62 } else { 0.82 / m.of }, 34pt)
      let middle = at(m.at) + m.beside * (width + 1.5pt)
      let round = if m.whole { if m.below { (bottom: 2pt) } else { (top: 2pt) } } else { 0pt }
      let tall = calc.max((m.to - m.from) * high, 0.6pt)
      place(dx: middle - width / 2, dy: up(m.to), rect(width: width, height: tall, inset: 0pt, fill: rgb(m.colour), radius: round, stroke: if m.whole { none } else { (top: 1pt + white) }, if m.inside != "" and tall > 10pt and width > 14pt { align(center + horizon, text(8pt, white, weight: 600, m.inside)) }))
      if m.text != "" {
        place(dx: middle - 30pt, dy: if m.below { up(m.from) + 3pt } else { up(m.to) - 11pt }, box(width: 60pt, align(center, text(8.5pt, weight: 600, m.text))))
      }
    }
    if x.bars.len() > 0 and not x.bars.first().whole and x.keys.len() > 1 {
      for (i, end) in x.ends.enumerate() {
        place(dx: at(i) - 30pt, dy: up(end.at) - 11pt, box(width: 60pt, align(center, text(8.5pt, weight: 600, end.text))))
      }
    }
    for l in x.lines {
      for (a, b) in l.parts {
        place(line(start: (at(a.at), up(a.y)), end: (at(b.at), up(b.y)), stroke: (paint: rgb(l.colour), thickness: 1.8pt, cap: "round")))
      }
      for p in l.points {
        place(dx: at(p.at) - 3pt, dy: up(p.y) - 3pt, circle(radius: 3pt, fill: rgb(l.colour), stroke: 1pt + white))
      }
    }
    for (i, label) in x.labels.enumerate() {
      place(dx: left + slot * i, dy: high + 6pt, box(width: slot, align(center, words(label, size: 8pt))))
    }
  })
})

// One name under the other, for names that need room.
#let lying(x) = layout(size => {
  let left = calc.min(size.width * 0.42, x.names * 1pt)
  let beside = if x.bars.len() > 0 { x.bars.first().of } else { 1 }
  let thick = if beside > 1 { 9pt } else if of.wide and x.labels.len() > 6 { 12pt } else { 15pt }
  let wide = size.width - left - 44pt
  for (i, label) in x.labels.enumerate() {
    block(above: 0pt, below: 4.5pt, height: thick * beside, width: 100%, breakable: false, {
      place(horizon, box(width: left - 9pt, words(label, size: 9pt)))
      for m in x.bars.filter(m => m.at == i) {
        let long = calc.max((m.to - m.from) * wide, 0.6pt)
        place(dx: left + m.from * wide, dy: if beside > 1 { m.nth * thick } else { 0pt }, rect(width: long, height: if beside > 1 { thick - 1pt } else { thick }, inset: 0pt, fill: rgb(m.colour), stroke: if m.whole { none } else { (right: 1.2pt + white) }, if m.inside != "" and long > 13pt { align(center + horizon, text(8pt, white, weight: 600, m.inside)) }))
        if beside > 1 {
          place(dx: left + m.to * wide + 5pt, dy: m.nth * thick, text(8pt, x.ends.at(i).each.at(m.nth)))
        }
      }
      if beside == 1 {
        place(horizon, dx: left + x.ends.at(i).at * wide + 6pt, text(9pt, weight: 600, x.ends.at(i).text))
      }
    })
  }
})

// A closed line in short steps, since a part of a ring is no form of this language.
#let ring(x) = {
  let r = 50pt
  let on(share, r2) = (r + r2 * calc.sin(share * 360deg), r - r2 * calc.cos(share * 360deg))
  let piece(s) = {
    let n = calc.max(2, calc.ceil((s.to - s.from) * 90))
    let steps = range(n + 1).map(i => s.from + (s.to - s.from) * i / n)
    polygon(fill: rgb(s.colour), stroke: 1.2pt + white, ..steps.map(t => on(t, r)), ..steps.rev().map(t => on(t, r * 0.6)))
  }
  // Beside two others there is no room for the shares, and the ring shows them.
  layout(size => block(width: calc.min(size.width, 118mm), grid(columns: (2 * r + 14pt, 1fr), align: horizon,
    box(width: 2 * r, height: 2 * r, {
      for s in x.slices.filter(s => s.to > s.from) { place(piece(s)) }
      place(center + horizon, text(15pt, weight: 600, x.whole))
    }),
    {
      let wide = size.width > 84mm
      grid(columns: (auto, 1fr, auto) + if wide { (auto,) }, column-gutter: if wide { 9pt } else { 6pt }, row-gutter: 8pt,
        align: (left, left, right, right).map(a => a + horizon),
        ..x.slices.map(s => (circle(radius: 3.6pt, fill: rgb(s.colour)), words(s.name, size: 9pt), text(9pt, weight: 600, s.text)) + if wide { (text(9pt, soft, s.share),) }).flatten())
    })))
}

#let chart(x, high) = block(width: 100%, breakable: false, above: 0pt, below: 0pt, {
  if x.unit != "" { block(above: 0pt, below: 7pt, text(8.5pt, soft)[In #x.unit]) }
  if x.kind == "ring" { ring(x) } else if x.kind == "lying" { lying(x) } else { v(12pt); standing(x, high) }
  if x.kind != "ring" { keys(x) }
})

// ------------------------------------------------------------- the first page

#block(width: 100%, fill: deep, outset: (x: side, top: above-page), inset: (bottom: if of.wide { 8mm } else { 11mm }), above: 0pt, below: if of.wide { 7mm } else { 8mm }, {
  set text(fill: white)
  v(-12mm)
  grid(columns: (1fr, auto), align: horizon, named((mark: 20pt, size: 11pt)), text(9.5pt, of.day))
  v(if of.wide { 6mm } else { 12mm })
  let long = of.headline.text.len()
  block(width: if of.wide { 100% } else { 86% }, {
    set par(leading: 0.42em)
    words(of.headline, size: if long < 60 { 29pt } else if long < 90 { 24pt } else { 20pt }, weight: 600)
  })
  v(4mm)
  for x in of.below {
    v(2.2mm)
    block(width: if of.wide { 100% } else { 80% }, above: 0pt, below: 0pt, words(x, size: 11pt, fill: rgb(of.looks.ON_DEEP)))
  }
})

#for line in of.words { block(width: 100%, below: 7pt, words(line, size: 10.5pt)) }
#if of.words.len() > 0 { v(4mm) }

#let across = if of.wide { 8 } else { 4 }
#for some in of.figures.chunks(across) {
  let n = some.len()
  grid(columns: (1fr,) * n, gutter: 7mm, ..some.map(x => {
    block(above: 0pt, below: 0pt, {
      text(if x.long { 17pt } else { 30pt }, weight: 600, fill: rgb(x.ink), x.text)
      if x.unit != "" { h(3pt); text(10pt, soft, x.unit) }
    })
    v(3mm)
    set par(leading: 0.5em)
    words(x.label, size: 9.5pt, fill: soft)
  }))
  v(5mm)
}

#let front(s, high) = block(width: 100%, above: 0pt, below: 0pt, breakable: false, {
  block(above: 0pt, below: 0pt, words(s.title, size: 12pt, weight: 600))
  v(2.5mm)
  chart(s.chart, high)
})
#let fronts = of.sections.filter(s => s.front)
#if fronts.len() > 0 {
  // Two by two, on a page that lies up to three. Of an odd number one has the whole width: the first, unless it is a
  // ring, which has nothing to fill it with.
  let many = fronts.len()
  let ring = many > 1 and fronts.first().chart.kind == "ring"
  let first = if many == 1 or (many == 3 and not ring and not of.wide) { 1 } else { 0 }
  for s in fronts.slice(0, first) {
    front(s, 46mm)
    v(6mm)
  }
  for some in fronts.slice(first).chunks(if of.wide and many == 3 { 3 } else { 2 }) {
    grid(columns: some.map(_ => 1fr), gutter: 10mm, ..some.map(s => front(s, 42mm)))
    v(6mm)
  }
}

#let decision(i, x) = block(width: 100%, stroke: (top: hair), inset: (y: 6.5pt), above: 0pt, below: 0pt, breakable: false, grid(
  columns: (9mm, 1fr, 30mm), align: horizon,
  text(15pt, weight: 600, fill: brand, str(i + 1)),
  { set par(spacing: 5.5pt); text(10.5pt, weight: 600, x.do); parbreak(); text(9pt, soft, x.why) },
  if x.many != "" { align(right)[#text(13pt, weight: 600, x.many) #text(9pt, soft, x.waits)] },
))
// As many as the page still has room for; when that is hardly any, they begin the next one.
// The room is measured from a mark of its own: this block itself moves with the new page, and would then find room.
#if of.decide.len() > 0 {
  [#block(height: 0pt, above: 0pt, below: 0pt)<before-decide>]
  context {
    let rows = of.decide.enumerate().map(((i, x)) => decision(i, x))
    let wide = if of.wide { 297mm } else { 210mm } - 2 * side  // page.width is that of a page that stands
    let head = block(above: 0pt, below: 6pt, text(12pt, weight: 600)[Decide first])
    let room = high-page - 17mm - locate(<before-decide>).position().y - 26pt
    let fits(room) = {
      let (n, used) = (0, 0pt)
      for x in rows {
        used += measure(width: wide, x).height
        if used > room { break }
        n += 1
      }
      n
    }
    let n = calc.min(fits(room), if of.wide { 6 } else { 9 })
    if n < calc.min(2, rows.len()) {
      pagebreak(weak: true)
      n = calc.min(rows.len(), 9)
    }
    head
    for x in rows.slice(0, n) { x }
  }
}

// ------------------------------------------------------------- the parts

#let cell(c, strong: false) = {
  let look = if c.unknown { rgb(of.unsure) } else { ink }
  set par(spacing: 5pt)
  if c.tone != none {
    box(fill: rgb(c.tone.at(0)), radius: 3pt, inset: (x: 4pt), outset: (y: 2.5pt), text(8.5pt, fill: rgb(c.tone.at(1)), weight: 600, c.text))
  } else {
    words(c, fill: look, weight: if c.strong or strong { 600 } else { 400 })
    if c.unit != "" { text(8.5pt, soft)[ #c.unit] }
  }
  if c.sub != none and c.sub.text != "" { parbreak(); words(c.sub, size: 8.5pt, fill: soft) }
}

// The heading of a group, over its rows; it stands again where they go on, on the next page.
#let heading-of(head, n, first) = table.cell(colspan: n, inset: (x: 0pt, top: if first { 4pt } else { 12pt }, bottom: 1pt), align: left, stroke: none, block(
  width: 100%, fill: if head.ink == none { rgb(of.looks.HEAD) } else { rgb(head.ink) }, inset: (x: 7pt, y: 6pt), radius: 2pt, {
    let on = if head.ink == none { ink } else { white }
    grid(columns: (1fr, auto), align: horizon, { words(head.name, size: 10.5pt, weight: 600, fill: on); if head.called != "" { h(7pt); text(9pt, fill: if head.ink == none { soft } else { on }, head.called) } }, text(9pt, fill: on, head.many))
  },
))

#let rows-of(s) = {
  let n = s.heads.len()
  let grouped = s.groups.first().head != none
  let out = ()
  for (k, group) in s.groups.enumerate() {
    if grouped { out.push(table.header(level: 2, heading-of(group.head, n, k == 0))) }
    out += group.rows.flatten().map(c => cell(c))
    if group.more != "" { out.push(table.cell(colspan: n, align: left, stroke: none, text(8.5pt, soft, group.more))) }
  }
  if s.foot.len() > 0 { out += s.foot.map(c => table.cell(fill: rgb(of.looks.TINT), cell(c, strong: true))) }
  set text(9pt)
  set table.cell(breakable: false)
  table(
    columns: s.widths.map(w => w * 1fr),
    inset: (x: 7pt, y: if close { 4.8pt } else { 6.5pt }),
    align: (c, r) => (if s.right.at(c) { right } else { left }) + (if r == 0 { bottom } else { horizon }),
    stroke: (c, r) => if r > 0 { (bottom: hair) } else if not grouped { (bottom: 1pt + brand) },
    table.header(..s.heads.map(h => text(8.5pt, soft, h))),
    ..out,
  )
}

// A short table stays whole; a longer one is cut between its rows, and its head stands on every page.
#let whole-most = 9
#let titled(s) = block(above: 0pt, below: 0pt, sticky: true, width: 100%, {
  words(s.title, size: 18pt, weight: 600)
  if s.about.text != "" { parbreak(); words(s.about, size: 10pt, fill: soft) }
  v(7pt)
})
#let rest = of.sections.filter(s => not s.front or s.table)
#if rest.len() > 0 { pagebreak(weak: true) }
#for (i, s) in rest.enumerate() {
  if i > 0 { v(10mm, weak: true) }
  let many = s.groups.map(g => g.rows.len()).sum(default: 0)
  block(breakable: s.table and many > whole-most, above: 0pt, below: 0pt, width: 100%, {
    titled(s)
    if s.empty { text(soft)[Nothing in the plan fits this.] } else {
      if s.chart != none and not s.front { chart(s.chart, if of.wide { 44mm } else { 52mm }); if s.table { v(4mm) } }
      if s.table { rows-of(s) }
    }
  })
  if s.table and not s.empty { block(above: 7pt, below: 0pt, text(8pt, soft, s.note)) }
}
