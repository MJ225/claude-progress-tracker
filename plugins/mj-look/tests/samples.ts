// Replies that hold each kind of picture, for the tests and the preview pictures.
const fence = (language: string, source: string) => `\`\`\`${language}\n${source.trim()}\n\`\`\``
export const chart = (source: string) => fence('mermaid', source)

export const CHARTS: Record<string, string> = {
  // How something goes.
  flow: `flowchart TD
  A([Loaf comes back]) --> B{Is it stale?}
  B -->|Yes| C[Give the money back]
  B -->|No| D[Ask what was wrong]
  D -.->|No answer in a day| C
  C ==> E([Closed])`,
  across: `flowchart LR
  A[Idea] --> B[Test bake] --> C{Good?}
  C -->|yes| D[On the menu]
  C -->|no| B`,
  journey: `journey
  title Saturday at the bakery
  section Outside
    Smells the bread: 5: Guest
    Finds the end of the queue: 2: Guest
  section Inside
    Picks a loaf: 4: Guest, Baker
    Card machine is down: 1: Guest, Cashier
    Pays in cash: 3: Guest, Cashier
  section Home
    First slice: 5: Guest`,
  git: `gitGraph
  commit id: "Menu page"
  commit id: "Prices" tag: "v1.0"
  branch autumn
  commit id: "Pumpkin loaf"
  commit id: "New photos" type: HIGHLIGHT
  checkout main
  commit id: "Fix the map"
  branch hours
  commit
  checkout main
  merge autumn tag: "v1.1"
  merge hours
  commit id: "Holiday banner"`,
  // When it happens.
  gantt: `gantt
  title Opening a second shop
  dateFormat YYYY-MM-DD
  section Place
  Sign the lease :done, lease, 2027-01-04, 5d
  Paint and floor :active, paint, after lease, 14d
  section Kitchen
  Order the oven :crit, oven, 2027-01-06, 18d
  Test bake :test, after oven, 4d
  section People
  Train two bakers :train, 2027-01-18, 12d
  Doors open :milestone, open, after train, 0d`,
  timeline: `timeline
  title Corner Bakery
  section One oven
  2021 : Stall at the market
  2022 : First shop : Forty loaves a day
  section Two ovens
  2024 : Rye joins the menu
  2025 : Bread for six cafés : Night shift begins
  2026 : A second shop`,
  // How much of it.
  bars: `xychart-beta
  title "Loaves a day"
  x-axis [Mon, Tue, Wed, Thu, Fri, Sat]
  y-axis "Loaves" 0 --> 400
  bar [140, 155, 150, 190, 260, 365]
  line [120, 130, 150, 170, 220, 300]`,
  pie: `pie title What a loaf costs
  "Work" : 46
  "Flour" : 21
  "Rent" : 19
  "Power" : 9
  "Bags" : 5`,
  radar: `radar-beta
  title Two flours
  axis taste["Taste"], price["Price"], rise["Rise"], keep["Keeps fresh"], supply["Supply"]
  curve mill["Village mill"]{95, 45, 80, 85, 55}
  curve bulk["Wholesale"]{60, 90, 75, 50, 95}
  max 100`,
  sankey: `sankey-beta
Flour,Dough,300
Water,Dough,190
Rye,Dough,70
Dough,Loaves,430
Dough,Rolls,130
Loaves,Sold,385
Loaves,Given away,45
Rolls,Sold,130`,
  treemap: `treemap-beta
"Bread"
    "Sourdough": 380
    "Rye": 150
    "Baguette": 210
"Sweet"
    "Buns": 170
    "Cake"
      "Lemon": 60
      "Carrot": 45
"Coffee": 240
"Jam": 35`,
  // What there is to think about, and to do.
  mindmap: `mindmap
  root((Second shop))
    Place
      Near the station
      Old post office
    Menu
      Bread
        Rye
        Sourdough
      Soup at noon
    People
      Two bakers
      Weekend help
    style guide
      Signs`,
  quadrant: `quadrantChart
  title What to bake next
  x-axis Quick to make --> Slow to make
  y-axis Few ask --> Many ask
  quadrant-1 Plan for it
  quadrant-2 Start now
  quadrant-3 When it is calm
  quadrant-4 Leave it
  Cinnamon buns: [0.25, 0.85]
  Croissants: [0.85, 0.9]
  Crackers: [0.2, 0.25]
  Panettone: [0.9, 0.3]
  Focaccia: [0.3, 0.8]`,
  kanban: `kanban
  Next
    [Find a baker for the night shift]@{ priority: 'Very High', assigned: 'Lena' }
    [Price list for cafés]
  now[Under way]
    oven[Get the oven serviced]@{ priority: 'High', assigned: 'Omar', ticket: BK-31 }
  Done
    [New aprons]@{ priority: 'Low' }
    [Allergy signs]@{ assigned: 'Lena' }
    [Flour for March]`,
  // What it is made of.
  architecture: `architecture-beta
  group shop(cloud)[Online shop]
  service phone(internet)[Phone]
  service site(server)[Order page] in shop
  service book(database)[Orders] in shop
  service pics(disk)[Photos] in shop
  service till(server)[Till]
  phone:R --> L:site
  site:R --> L:book
  site:B --> T:pics
  book:R --> L:till`,
  c4: `C4Context
  title How an order reaches the oven
  Person(guest, "Guest", "Wants bread at eight")
  System_Boundary(own, "Corner Bakery") {
    System(site, "Order page", "Takes orders until midnight")
    SystemDb(book, "Order book", "One line for each loaf")
  }
  System_Ext(pay, "Payment service", "Takes the money")
  Rel(guest, site, "Orders", "HTTPS")
  Rel(site, book, "Writes to")
  Rel(site, pay, "Charges with")`,
  block: `block-beta
  columns 3
  counter["Counter"] till["Till"] safe[("Safe")]
  space shelf["Shelf"] space
  oven["Oven room"]:3
  counter -- "sale" --> till
  till --> safe
  shelf --> counter
  oven --> shelf`,
  packet: `packet-beta
  title Code on a bread label
  0-7: "Shop"
  8-15: "Kind of bread"
  16-27: "Weight in grams"
  28: "Rye"
  29: "Nuts"
  30: "Milk"
  31: "Eggs"
  32-47: "Day it was baked"
  48-63: "Check digits"`,
}

export const MATHS: Record<string, string> = {
  quadratic: '$$\nx = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}\n$$',
  aligned: fence('math', '\\text{price} = \\frac{\\text{cost}}{1 - \\text{margin}} \\\\\n= \\frac{2.40}{1 - 0.4} = 4.00'),
  sum: '\\[ \\sum_{i=1}^{n} i^2 = \\frac{n(n+1)(2n+1)}{6} \\]',
  matrix: '$$\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}, \\quad f(x) = \\begin{cases} x^2 & \\text{if } x \\ge 0 \\\\ -x & \\text{otherwise} \\end{cases}$$',
  marks: '$$\\hat{y} = \\bar{x} + \\vec{v} \\cdot \\dot{u}, \\quad \\lim_{n \\to \\infty} \\sin\\left(\\frac{1}{n}\\right) = 0, \\quad A \\xrightarrow{\\text{bake}} B$$',
  sentence: 'The curve is $x^2 + \\alpha$, half of it is $\\frac{a}{b}$, and a ticket is $5 or $6.',
}

const tones = { NOTE: 'The shop is closed on Sunday.', TIP: 'Press `Tab` to take the first idea.', IMPORTANT: 'Back up the sheet first.', WARNING: 'This sends **real** emails.', CAUTION: 'A deleted order is gone for good.' }
export const VISUALS: Record<string, string> = {
  alerts: Object.entries(tones).map(([tone, text]) => `> [!${tone}]\n> ${text}`).join('\n\n'),
  tasks: 'Before we open:\n\n- [x] Paint the walls\n- [x] Print the `menu`\n- [ ] Hang the lamps\n    - [ ] Over the counter\n- [ ] Ask Omar about the bell',
  change: `Here is the fix:\n\n${fence('diff', '--- a/shop/total.ts\n+++ b/shop/total.ts\n@@ -11,3 +11,4 @@\n function total(cart) {\n-  return cart.sum - cart.coupon\n+  const off = cart.sum * cart.coupon / 100\n+  return cart.sum - off\n }')}`,
  colours: '| Where | Paint | Coats |\n| --- | --- | --- |\n| Front door | #007939 | 2 |\n| Ceiling | `#fff9ee` | 1 |\n| Window frames | #b64d03 or #006a80 | 3 |',
  code: 'Run `npm test` first, then set `isOpen` to `true`.\n\n- `price` is in rupees\n- `size` is one of `S`, `M` or `L`',
  pair: `Side by side:\n\n${chart(CHARTS.pie!)}\n\n${chart(CHARTS.bars!)}\n\nAnd so on.`,
}
