// A file of the assistant on paper. All that stands in it comes from paper_pdf.py as data: no word of a file or of the
// provider is ever read as a sign of this language.
#let of = json("paper.json")
#let ink = rgb(of.ink)
#let muted = rgb(of.muted)
#let brand = rgb(of.brand)
#let hair = 0.5pt + rgb(of.line)
#let side(said) = if said.rtl { rtl } else { ltr }
#let place-of(said) = if said.rtl { right } else { left }
// Words that can be Arabic, each read from its own side.
#let words(said, ..look) = align(place-of(said), text(dir: side(said), lang: if said.rtl { "ar" } else { "en" }, ..look, said.text))

#set document(title: of.title.text, author: "Nexus", date: none)
#set text(font: ("Archivo", "Archivo Ext", "IBM Plex Sans Arabic"), size: 9pt, fill: ink)
#set page(
  paper: "a4",
  flipped: true,
  margin: (x: 14mm, top: 14mm, bottom: 15mm),
  footer: context text(7.5pt, muted)[Nexus #h(1fr) #counter(page).display("1 / 1", both: true)],
)

#block(width: 100%, fill: brand, radius: 5pt, inset: (x: 14pt, y: 12pt))[
  #words(of.title, size: 19pt, weight: 600, fill: white)
  #v(-4pt)
  #align(place-of(of.title), text(8.5pt, fill: white, of.made))
]

#for line in of.words {
  block(width: 100%, above: 9pt, below: 0pt, words(line, size: 10.5pt))
}

// ------------------------------------------------------------- charts

#let key(x) = box(baseline: -1pt, height: 7pt)[#box(rect(width: 7pt, height: 7pt, radius: 1.5pt, fill: rgb(x.colour)))#h(4pt)#text(8pt, muted, x.name)]

// Every length is a share of the plot, worked out before (0 at the foot, 1 at the top).
#let standing(x, high) = layout(size => {
  let left = x.room * 1pt
  let wide = size.width - left - 4pt
  let slot = wide / x.labels.len()
  let up(share) = (1 - share) * high
  box(width: 100%, height: high + 22pt, {
    for t in x.ticks {
      place(dx: left, dy: up(t.at), line(length: wide, stroke: if t.zero { 0.8pt + muted } else { hair }))
      place(dx: 0pt, dy: up(t.at) - 4pt, box(width: left - 5pt, align(right, text(7.5pt, muted, t.text))))
    }
    for m in x.bars {
      let width = calc.min(slot * m.width, 24pt)
      let middle = left + slot * (m.at + 0.5) + (m.beside * (width + 1.5pt))
      let round = if m.whole { if m.below { (bottom: 2.5pt) } else { (top: 2.5pt) } } else { 0pt }
      place(dx: middle - width / 2, dy: up(m.to), rect(width: width, height: calc.max((m.to - m.from) * high, 0pt), fill: rgb(m.colour), radius: round, stroke: if m.whole { none } else { 0.8pt + white }))
      if m.text != "" {
        place(dx: middle - 30pt, dy: if m.below { up(m.from) + 2pt } else { up(m.to) - 10pt }, box(width: 60pt, align(center, text(7.5pt, m.text))))
      }
    }
    for l in x.lines {
      for (a, b) in l.parts {
        place(line(start: (left + slot * (a.at + 0.5), up(a.y)), end: (left + slot * (b.at + 0.5), up(b.y)), stroke: (paint: rgb(l.colour), thickness: 1.6pt, cap: "round")))
      }
      for p in l.points {
        place(dx: left + slot * (p.at + 0.5) - 3pt, dy: up(p.y) - 3pt, circle(radius: 3pt, fill: rgb(l.colour), stroke: 1pt + white))
      }
    }
    for (i, label) in x.labels.enumerate() {
      place(dx: left + slot * i, dy: high + 6pt, box(width: slot, align(center, words(label, size: 7.5pt, fill: muted))))
    }
  })
})

// One name under the other, for names that need room.
#let lying(x, high) = layout(size => {
  let left = calc.min(size.width * 0.45, x.names * 1pt)
  let step = calc.min(calc.max(high / x.labels.len(), 17pt), 30pt)
  let wide = size.width - left - 52pt
  for (i, label) in x.labels.enumerate() {
    let mine = x.bars.filter(m => m.at == i)
    block(above: 0pt, below: 0pt, height: step, width: 100%, breakable: false, {
      place(dy: 0.5pt, box(width: left - 8pt, height: 12pt, clip: true, align(right + horizon, words(label, size: 8pt))))
      place(dx: left, dy: 0pt, line(angle: 90deg, length: step, stroke: 0.8pt + muted))
      for m in mine {
        place(dx: left + m.from * wide, dy: 1.5pt, rect(width: calc.max((m.to - m.from) * wide, 0.5pt), height: 10pt, fill: rgb(m.colour), radius: if m.whole { (right: 2.5pt) } else { 0pt }, stroke: if m.whole { none } else { 0.8pt + white }))
      }
      place(dx: left + x.ends.at(i).at * wide + 5pt, dy: 2pt, text(8pt, x.ends.at(i).text))
    })
  }
})

#let chart(x, height: auto) = block(width: 100%, height: height, stroke: hair, radius: 5pt, inset: 11pt, breakable: false)[
  #words(x.title, size: 10.5pt, weight: 600)
  #if x.keys.len() > 1 { v(-3pt); x.keys.map(key).join(h(12pt)) }
  #v(if x.lying { 2pt } else { 8pt })
  #if x.lying { lying(x, 140pt) } else { standing(x, 118pt) }
]

#let charts = of.sections.filter(s => s.chart != none).map(s => s.chart)
#if charts.len() > 0 {
  v(8pt)
  let pairs = charts.chunks(2)
  for pair in pairs {
    if pair.len() == 1 { chart(pair.first()) } else {
      // Beside each other they end at the same height.
      layout(size => {
        let wide = (size.width - 10pt) / 2
        let high = calc.max(..pair.map(x => measure(width: wide, chart(x)).height))
        grid(columns: (1fr, 1fr), gutter: 10pt, ..pair.map(x => chart(x, height: high)))
      })
    }
    v(2pt)
  }
}

// ------------------------------------------------------------- tables

#for s in of.sections {
  v(10pt, weak: true)
  block(width: 100%, sticky: true, below: 6pt)[
    #words(s.title, size: 13pt, weight: 600, fill: brand)
    #v(-5pt)
    #text(8pt, muted, s.shown)
  ]
  if s.rows.len() == 0 {
    text(muted)[Nothing in the plan fits this.]
  } else {
    set text(8pt)
    table(
      columns: s.widths.map(w => w * 1fr),
      inset: (x: 5pt, y: 4pt),
      align: (c, r) => (if s.right.at(c) { right } else { left }) + (if r == 0 { horizon } else { top }),
      fill: (c, r) => if r == 0 { brand } else if s.foot and r == s.rows.len() { rgb(of.tint) } else if calc.even(r) { rgb(of.stripe) },
      stroke: (c, r) => if r > 0 { (bottom: hair) },
      table.header(..s.heads.map(h => text(fill: white, weight: 600, h))),
      ..s.rows.enumerate().map(((i, row)) => row.map(cell => {
        let last = s.foot and i == s.rows.len() - 1
        if cell.tone != none {
          box(fill: rgb(cell.tone.at(0)), radius: 3pt, inset: (x: 4pt), outset: (y: 2.5pt), text(fill: rgb(cell.tone.at(1)), weight: 600, cell.text))
        } else {
          text(fill: if cell.unknown { rgb(of.unsure) } else { ink }, weight: if last { 600 } else { 400 }, dir: if cell.rtl { rtl } else { ltr }, cell.text)
        }
      })).flatten(),
    )
    if s.note != "" { text(8pt, muted, s.note) }
  }
}
