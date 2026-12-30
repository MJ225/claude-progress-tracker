// The signs a formula is made of, the names each goes by, and how much room they ask for.

/** What a sign does in a line: stand there, name a function, join two things, set two sides against each other, hold, or pause. */
export type Role = 'letter' | 'name' | 'join' | 'match' | 'open' | 'shut' | 'pause'

/** The room each asks for before and after itself, as a share of the size. */
export const ROOM: Record<Role, readonly [before: number, after: number]> = {
  letter: [0, 0], name: [0.15, 0.15], join: [0.2, 0.2], match: [0.26, 0.26], open: [0, 0], shut: [0, 0], pause: [0, 0.18],
}

/** Whether a sign such as − has something before it to join. If not, it belongs to what follows, as in −x. */
export const hasPartner = (before: Role | undefined) => before === 'letter' || before === 'shut'

/** A list such as `≤ le leq, ≥ ge geq`, turned round: from each name to its sign. */
const byName = (list: string): [name: string, sign: string][] => list.split(',').flatMap(entry => {
  const [sign = '', ...names] = entry.trim().split(/\s+/)
  return names.map((name): [string, string] => [name, sign])
})

export const GREEK = new Map(byName(`α alpha, β beta, γ gamma, δ delta, ε varepsilon, ϵ epsilon, ζ zeta, η eta, θ theta, ϑ vartheta, ι iota, κ kappa varkappa, λ lambda, μ mu, ν nu, ξ xi,
  ο omicron, π pi, ϖ varpi, ρ rho, ϱ varrho, σ sigma, ς varsigma, τ tau, υ upsilon, φ varphi, ϕ phi, χ chi, ψ psi, ω omega`))
/** Those that look like Latin ones have names as well. */
export const GREEK_CAPITALS = new Map(byName(`Α Alpha, Β Beta, Γ Gamma varGamma, Δ Delta varDelta, Ε Epsilon, Ζ Zeta, Η Eta, Θ Theta varTheta, Ι Iota, Κ Kappa, Λ Lambda varLambda, Μ Mu, Ν Nu, Ξ Xi varXi,
  Ο Omicron, Π Pi varPi, Ρ Rho, Σ Sigma varSigma, Τ Tau, Υ Upsilon varUpsilon, Φ Phi varPhi, Χ Chi, Ψ Psi varPsi, Ω Omega varOmega`))

/** By what a reader meets them in. */
const SUBJECTS: readonly { role: Role; signs: string }[] = [
  // Reckoning.
  { role: 'join', signs: '× times, ÷ div, ± pm, ∓ mp, ⋅ cdot, ∗ ast, ⋆ star, ∘ circ, ∙ bullet, ≀ wr, ⨿ amalg, † dagger dag, ‡ ddagger ddag' },
  { role: 'join', signs: '⊕ oplus, ⊖ ominus, ⊗ otimes, ⊘ oslash, ⊙ odot, ⊞ boxplus, ⊟ boxminus, ⊠ boxtimes, ⊡ boxdot, ◯ bigcirc, ⋄ diamond, ⋉ ltimes, ⋊ rtimes, ◃ triangleleft, ▹ triangleright, △ bigtriangleup, ▽ bigtriangledown' },
  // Is it the same, or more, or less?
  { role: 'match', signs: '= eq, ≠ ne neq, ≈ approx, ≊ approxeq, ≡ equiv, ∼ sim thicksim, ≃ simeq, ≅ cong, ≜ triangleq, ≐ doteq, ≔ coloneqq coloneq, ≕ eqqcolon, ≍ asymp, ∝ propto varpropto, ≁ nsim, ≇ ncong' },
  { role: 'match', signs: '< lt, > gt, ≤ le leq leqslant leqq, ≥ ge geq geqslant geqq, ≪ ll, ≫ gg, ⋘ lll, ⋙ ggg, ≲ lesssim, ≳ gtrsim, ≶ lessgtr, ≷ gtrless, ≮ nless, ≯ ngtr, ≰ nleq nleqslant nleqq, ≱ ngeq ngeqslant ngeqq, ⪇ lneq, ⪈ gneq, ≨ lneqq lvertneqq, ≩ gneqq gvertneqq, ⋦ lnsim, ⋧ gnsim, ⪉ lnapprox, ⪊ gnapprox' },
  { role: 'match', signs: '≺ prec, ≻ succ, ⪯ preceq preccurlyeq, ⪰ succeq succcurlyeq, ⊀ nprec, ⊁ nsucc, ⋠ npreceq, ⋡ nsucceq, ⪵ precneqq, ⪶ succneqq, ⋨ precnsim, ⋩ succnsim, ⪹ precnapprox, ⪺ succnapprox, ⊲ vartriangleleft lhd, ⊳ vartriangleright rhd, ⊴ trianglelefteq unlhd, ⊵ trianglerighteq unrhd, ⋪ ntriangleleft, ⋫ ntriangleright, ⋬ ntrianglelefteq, ⋭ ntrianglerighteq' },
  // Sets.
  { role: 'letter', signs: '∅ emptyset varnothing O, ℕ N, ℤ Z, ℚ Q, ℝ R, ℂ C, ∁ complement, ℵ aleph, ℶ beth, ℷ gimel' },
  { role: 'join', signs: '∪ cup, ∩ cap, ⊎ uplus, ⊔ sqcup, ⊓ sqcap, ⋓ Cup, ⋒ Cap, ∖ setminus smallsetminus' },
  { role: 'match', signs: '∈ in isin, ∋ ni owns, ∉ notin, ⊂ subset, ⊃ supset, ⊆ subseteq subseteqq, ⊇ supseteq supseteqq, ⊊ subsetneq varsubsetneq subsetneqq varsubsetneqq, ⊋ supsetneq varsupsetneq supsetneqq varsupsetneqq, ⊈ nsubseteq nsubseteqq, ⊉ nsupseteq nsupseteqq, ⊏ sqsubset, ⊐ sqsupset, ⊑ sqsubseteq, ⊒ sqsupseteq' },
  // Reasoning.
  { role: 'letter', signs: '∀ forall, ∃ exists, ∄ nexists, ¬ neg lnot, ⊤ top, ⊥ bot, ■ qed blacksquare QED, ✓ checkmark' },
  { role: 'join', signs: '∧ land wedge, ∨ lor vee, ⊻ veebar, ⊼ barwedge' },
  { role: 'match', signs: '⟹ implies Longrightarrow, ⟸ impliedby Longleftarrow, ⟺ iff Longleftrightarrow, ⊢ vdash, ⊣ dashv, ⊨ models vDash, ⊩ Vdash, ⊬ nvdash, ⊭ nvDash, ⊮ nVdash, ⊯ nVDash, ∴ therefore, ∵ because, ≬ between' },
  // Which way it goes.
  { role: 'match', signs: '→ to rightarrow, ← gets leftarrow, ↔ leftrightarrow, ⟶ longrightarrow, ⟵ longleftarrow, ⟷ longleftrightarrow, ⇒ Rightarrow, ⇐ Leftarrow, ⇔ Leftrightarrow, ↦ mapsto, ⟼ longmapsto, ↛ nrightarrow, ↚ nleftarrow, ⇏ nRightarrow' },
  { role: 'match', signs: '↑ uparrow, ↓ downarrow, ↕ updownarrow, ⇑ Uparrow, ⇓ Downarrow, ⇕ Updownarrow, ↗ nearrow, ↘ searrow, ↙ swarrow, ↖ nwarrow, ↪ hookrightarrow, ↩ hookleftarrow, ↠ twoheadrightarrow, ↞ twoheadleftarrow, ⇀ rightharpoonup, ↼ leftharpoonup, ⇁ rightharpoondown, ↽ leftharpoondown, ⇌ rightleftharpoons, ⇋ leftrightharpoons, ⇝ leadsto rightsquigarrow, ↻ circlearrowright, ↺ circlearrowleft' },
  // Figures.
  { role: 'letter', signs: '∠ angle, ∡ measuredangle, ∢ sphericalangle, △ triangle vartriangle, □ square Box, ◇ Diamond, ◊ lozenge, ★ bigstar, ° degree' },
  { role: 'match', signs: '⊥ perp, ∥ parallel shortparallel, ∦ nparallel nshortparallel, ∣ mid shortmid, ∤ nmid nshortmid, ⋈ bowtie Join, ⌣ smile, ⌢ frown' },
  // Change, and what has no end.
  { role: 'letter', signs: '∂ partial, ∇ nabla, ∞ infty, ′ prime, ‵ backprime, ℏ hbar hslash, ℓ ell, ℜ Re, ℑ Im, ℘ wp, ı imath, ȷ jmath, ð eth, ϝ digamma, Ϝ Digamma, √ surd, … dots ldots dotsc dotso, ⋯ cdots dotsb dotsm dotsi, ⋮ vdots, ⋱ ddots' },
  // Out of other books.
  { role: 'letter', signs: '♠ spadesuit, ♣ clubsuit, ♡ heartsuit, ♢ diamondsuit, ♯ sharp, ♭ flat, ♮ natural, £ pounds, ¥ yen, § S, ¶ P, © copyright, ® circledR, \\ backslash' },
  // What stands round something.
  { role: 'open', signs: '( lparen, [ lbrack, { lbrace, ⟨ langle, ⌊ lfloor, ⌈ lceil, | lvert, ‖ lVert, ⌜ ulcorner, ⌞ llcorner' },
  { role: 'shut', signs: ') rparen, ] rbrack, } rbrace, ⟩ rangle, ⌋ rfloor, ⌉ rceil, | rvert, ‖ rVert, ⌝ urcorner, ⌟ lrcorner' },
  { role: 'letter', signs: '| vert, ‖ Vert |, : colon, _ _, % %, # #, & &, $ $' },
]
export const SIGNS = new Map(SUBJECTS.flatMap(({ role, signs }) => byName(signs).map(([name, sign]): [string, { sign: string; role: Role }] => [name, { sign, role }])))
// The braces are marks of the list above as well as signs, and a colon after a name leaves room.
SIGNS.set('{', { sign: '{', role: 'open' }).set('}', { sign: '}', role: 'shut' }).set('colon', { sign: ':', role: 'pause' })

/** What a sign does when it is typed itself, not by name. */
export const TYPED = new Map<string, Role>(Object.entries({
  open: '([⟨⌊⌈', shut: ')]⟩⌋⌉!?', pause: ',;', join: '+−*∗×÷±∓·⋅∘∧∨∪∩⊕⊗∖', match: ':=≠<>≤≥≪≫≈≡∼≅∝∈∉∋⊂⊃⊆⊇⊥→←↔↦⇒⇐⇔⟹⟺',
} satisfies Partial<Record<Role, string>>).flatMap(([role, signs]) => [...signs].map((sign): [string, Role] => [sign, role as Role])))

/** Large signs, with what is counted or joined above and below them. */
export const BIG = new Map(byName('∑ sum, ∏ prod, ∐ coprod, ⋃ bigcup, ⋂ bigcap, ⨄ biguplus, ⨆ bigsqcup, ⋀ bigwedge, ⋁ bigvee, ⨁ bigoplus, ⨂ bigotimes, ⨀ bigodot, ∫ int smallint, ∬ iint, ∭ iiint, ∮ oint, ∯ oiint'))
/** These keep their limits at the side. */
export const isIntegral = (sign: string) => '∫∬∭∮∯'.includes(sign)

const CIRCLE = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc']
/** Functions: round the circle, back again, along the hyperbola, and the rest. */
export const NAMED = new Set([...CIRCLE, ...CIRCLE.map(name => `arc${name}`), ...CIRCLE.map(name => `${name}h`), ...'exp ln log lg arg deg dim hom ker'.split(' ')])
/** Functions whose subscript stands below them, with how they are written. */
export const LIMITS = new Map([
  ...['lim', 'inf', 'sup', 'min', 'max', 'det', 'gcd', 'lcm', 'Pr'].map((name): [string, string] => [name, name]),
  ['liminf', 'lim inf'], ['limsup', 'lim sup'], ['injlim', 'inj lim'], ['projlim', 'proj lim'], ['argmin', 'arg min'], ['argmax', 'arg max'],
])

export type Accent = 'hat' | 'bar' | 'arrow' | 'dot' | 'dots' | 'tilde' | 'check' | 'cup' | 'ring' | 'acute' | 'grave' | 'under'
export const ACCENTS = new Map(byName('bar bar overline, hat hat widehat, tilde tilde widetilde, arrow vec overrightarrow, dot dot, dots ddot, ring mathring, check check widecheck, cup breve, acute acute, grave grave, under underline underbar') as [string, Accent][])

/** Room by name. It is counted in eighteenths of the size, as it is wherever formulas are set. */
export const SPACES = new Map([
  [3, ', thinspace'], [4, ': > medspace'], [5, '; thickspace'], [-3, '! negthinspace'], [-4, 'negmedspace'], [-5, 'negthickspace'], [4.5, 'space nobreakspace'], [9, 'enspace enskip'], [18, 'quad'], [36, 'qquad'],
].flatMap(([count, names]) => (names as string).split(' ').map((name): [string, number] => [name, (count as number) / 18])))
SPACES.set(' ', SPACES.get('space')!)

/** The alphabets that maths borrows its letters from: handwriting, letters with a double line, and black letter. */
const LETTERS = {
  script: '𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵' + '𝒶𝒷𝒸𝒹ℯ𝒻ℊ𝒽𝒾𝒿𝓀𝓁𝓂𝓃ℴ𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏',
  double: '𝔸𝔹ℂ𝔻𝔼𝔽𝔾ℍ𝕀𝕁𝕂𝕃𝕄ℕ𝕆ℙℚℝ𝕊𝕋𝕌𝕍𝕎𝕏𝕐ℤ' + '𝕒𝕓𝕔𝕕𝕖𝕗𝕘𝕙𝕚𝕛𝕜𝕝𝕞𝕟𝕠𝕡𝕢𝕣𝕤𝕥𝕦𝕧𝕨𝕩𝕪𝕫' + '𝟙',
  old: '𝔄𝔅ℭ𝔇𝔈𝔉𝔊ℌℑ𝔍𝔎𝔏𝔐𝔑𝔒𝔓𝔔ℜ𝔖𝔗𝔘𝔙𝔚𝔛𝔜ℨ' + '𝔞𝔟𝔠𝔡𝔢𝔣𝔤𝔥𝔦𝔧𝔨𝔩𝔪𝔫𝔬𝔭𝔮𝔯𝔰𝔱𝔲𝔳𝔴𝔵𝔶𝔷',
}
export type Alphabet = keyof typeof LETTERS
/** Each of those letters is the plain one in another dress, and Unicode knows which. */
const DRESSED = Object.fromEntries(Object.entries(LETTERS).map(([name, letters]) => [name, new Map([...letters].map(letter => [letter.normalize('NFKC'), letter]))])) as Record<Alphabet, Map<string, string>>
export const inAlphabet = (letter: string, alphabet: Alphabet): string => DRESSED[alphabet].get(letter) ?? letter
