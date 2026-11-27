// Curated Indian personal-finance guides the assistant retrieves from (RAG).
// Educational, not advice. Each guide names an official source and the date its
// figures were last checked; rates that change are labelled with their period.
// Last full review: 22 Nov 2026 (FY 2026-27, Income-tax Act 2025 in force).

export const KNOWLEDGE_REVIEWED = '2026-11-22';

export const ARTICLES = [
  {
    id: 'emergency-fund',
    title: 'Building an emergency fund',
    tags: ['emergency fund', 'savings', 'job loss', 'buffer', 'rainy day'],
    source: { name: 'RBI Financial Education', url: 'https://www.rbi.org.in/FinancialEducation/' },
    body: [
      'An emergency fund covers essential costs if income stops or a large unplanned bill arrives: medical bills, a job loss, urgent travel. A common guideline is three to six months of essential expenses (rent, groceries, bills, EMIs), more if income is irregular or you support dependents.',
      'Keep it where you can reach it within a day and where its value does not swing: a savings account, a sweep-in fixed deposit, or a liquid mutual fund. Equity investments are a poor home for it because they can fall exactly when you need the money.',
      'Build it gradually: a fixed transfer on payday, even a small one, works better than waiting for a large surplus. Refill it after you use it before restarting other goals.',
    ],
  },
  {
    id: 'budget-50-30-20',
    title: 'The 50/30/20 budget and adapting it',
    tags: ['budget', 'budgeting', 'needs', 'wants', 'saving rate', 'monthly plan'],
    source: { name: 'RBI Financial Education', url: 'https://www.rbi.org.in/FinancialEducation/' },
    body: [
      'The 50/30/20 rule splits take-home pay into roughly 50% needs (rent, groceries, bills, EMIs), 30% wants (eating out, shopping, entertainment) and 20% savings and debt repayment beyond minimums.',
      'It is a starting point, not a law. In high-rent cities needs often exceed 50%; then the usual fix is trimming wants rather than savings. Early in a career a higher savings share is easier to sustain before lifestyle costs grow.',
      'Track actual spending for a month or two before setting limits, then set category budgets for the two or three categories that drift most.',
    ],
  },
  {
    id: 'new-tax-regime',
    title: 'New tax regime: slabs and rebate (FY 2026-27)',
    tags: ['income tax', 'new regime', 'tax slabs', 'rebate', '87a', 'standard deduction', 'tax free income', 'salary tax'],
    source: { name: 'Income Tax Department', url: 'https://www.incometax.gov.in/' },
    body: [
      'The new regime is the default unless you opt for the old one. Slabs for FY 2026-27 (unchanged by Budget 2026): income up to ₹4,00,000 nil; ₹4,00,001 to ₹8,00,000 at 5%; ₹8,00,001 to ₹12,00,000 at 10%; ₹12,00,001 to ₹16,00,000 at 15%; ₹16,00,001 to ₹20,00,000 at 20%; ₹20,00,001 to ₹24,00,000 at 25%; above ₹24,00,000 at 30%. Health and education cess of 4% applies on the tax.',
      'Residents with taxable income up to ₹12,00,000 get a rebate of up to ₹60,000, which makes their tax nil (special-rate income such as capital gains is excluded). Salaried taxpayers also get a standard deduction of ₹75,000, so salary income up to ₹12,75,000 can end up tax-free. Marginal relief applies just above the threshold.',
      'Most deductions are not available in the new regime: no Section 80C, 80D or HRA exemption. The employer\'s contribution to NPS remains deductible. From 1 April 2026 the Income-tax Act, 2025 replaced the 1961 Act; section numbers changed but these slabs carried over.',
    ],
  },
  {
    id: 'old-tax-regime',
    title: 'Old tax regime and its deductions',
    tags: ['old regime', '80c', 'section 123', '80d', '80ccd', 'deductions', 'tax saving', 'hra', 'old slabs'],
    source: { name: 'Income Tax Department', url: 'https://www.incometax.gov.in/' },
    body: [
      'Old regime slabs: up to ₹2,50,000 nil; ₹2,50,001 to ₹5,00,000 at 5%; ₹5,00,001 to ₹10,00,000 at 20%; above ₹10,00,000 at 30% (higher exemption limits apply to senior citizens). A rebate of up to ₹12,500 makes tax nil for taxable income up to ₹5,00,000. The standard deduction for salary is ₹50,000.',
      'The main deductions: up to ₹1,50,000 a year for EPF, PPF, ELSS, life insurance premiums, home-loan principal, children\'s tuition fees, 5-year tax-saving FDs, NSC and Sukanya Samriddhi (Section 80C, now Section 123 of the Income-tax Act, 2025, same limit); health insurance premiums up to ₹25,000 for self and family, ₹50,000 if a senior citizen, plus a separate limit for parents (80D); and an extra ₹50,000 for your own NPS contributions (80CCD(1B)). HRA exemption is old-regime only.',
      'Deductions only pay off if you would make those payments anyway. Buying a product purely to save tax can cost more than the tax saved.',
    ],
  },
  {
    id: 'choosing-tax-regime',
    title: 'Old or new tax regime: how to compare',
    tags: ['which regime', 'old vs new', 'tax regime choice', 'switch regime', 'compare tax'],
    source: { name: 'Income Tax Department tax calculator', url: 'https://www.incometax.gov.in/iec/foportal/income-tax-calculator' },
    body: [
      'The comparison is simple in principle: work out tax under both regimes with your actual deductions and pick the lower. The old regime tends to win only when deductions are large, for example full 80C use plus HRA, health insurance and home-loan interest together.',
      'Salaried people without business income can choose each year when filing the return. Those with business income can switch back to the new regime only a limited number of times, so the choice matters more.',
      'The Income Tax Department\'s online calculator compares both regimes. For complex situations (capital gains, property, business income) a chartered accountant can confirm the better option.',
    ],
  },
  {
    id: 'ppf',
    title: 'Public Provident Fund (PPF)',
    tags: ['ppf', 'public provident fund', 'tax free', 'long term saving', 'small savings', 'lock in'],
    source: { name: 'National Savings Institute', url: 'https://www.nsiindia.gov.in/' },
    body: [
      'PPF is a government-backed savings scheme with a 15-year lock-in. The interest rate is set every quarter; for October to December 2026 it is 7.1% a year, unchanged for several quarters. Interest is compounded yearly.',
      'You can deposit from ₹500 to ₹1,50,000 per financial year, at a bank or post office. Deposits qualify for the old-regime deduction (80C, now Section 123), and interest and maturity are tax-free.',
      'Partial withdrawals are allowed from the seventh financial year, loans between the third and sixth, and the account can be extended in blocks of five years after maturity. It suits long-term, low-risk goals rather than an emergency fund.',
    ],
  },
  {
    id: 'epf',
    title: 'Employees\' Provident Fund (EPF) and VPF',
    tags: ['epf', 'pf', 'provident fund', 'vpf', 'uan', 'epfo', 'salary deduction', 'retirement'],
    source: { name: 'EPFO', url: 'https://www.epfindia.gov.in/' },
    body: [
      'If you are covered by EPF, 12% of basic pay plus dearness allowance goes to your EPF account each month and your employer contributes 12% too, of which 8.33% (on wages up to the ceiling) goes to the Employees\' Pension Scheme. The interest rate declared for FY 2025-26 is 8.25%.',
      'You can add more through the Voluntary Provident Fund (VPF) at the same rate. Interest on your own contributions above ₹2,50,000 a year is taxable.',
      'Withdrawals after five years of continuous service are tax-free. Keep one UAN across jobs and transfer old balances instead of withdrawing them when you switch.',
    ],
  },
  {
    id: 'nps',
    title: 'National Pension System (NPS)',
    tags: ['nps', 'pension', 'retirement', '80ccd', 'tier 1', 'annuity', 'pfrda'],
    source: { name: 'PFRDA', url: 'https://www.pfrda.org.in/' },
    body: [
      'NPS is a market-linked retirement account regulated by PFRDA. Tier I is the locked pension account; Tier II is an optional flexible account. You choose how much goes into equity, corporate bonds and government securities, or use an age-based auto choice.',
      'In the old regime your own contributions get an extra deduction of up to ₹50,000 a year on top of the 80C limit. In both regimes, your employer\'s contribution to your NPS account is deductible within limits.',
      'At exit part of the corpus must be used to buy an annuity that pays a pension; the exact split and withdrawal rules are set by PFRDA and have been revised, so check the current rules before relying on a figure.',
    ],
  },
  {
    id: 'sip-mutual-funds',
    title: 'SIPs and mutual funds basics',
    tags: ['sip', 'mutual fund', 'investing', 'equity fund', 'index fund', 'expense ratio', 'direct plan', 'elss'],
    source: { name: 'SEBI Investor Website', url: 'https://investor.sebi.gov.in/' },
    body: [
      'A SIP (systematic investment plan) invests a fixed amount in a mutual fund every month. Buying regularly averages the purchase price over time and removes the temptation to time the market. Returns are not guaranteed; equity funds can fall sharply in the short term and suit goals at least five years away.',
      'Costs matter: direct plans have a lower expense ratio than regular plans because no distributor commission is paid. Index funds track a market index at low cost. ELSS funds give the old-regime 80C deduction and have a three-year lock-in.',
      'Check that anyone giving investment advice is a SEBI-registered investment adviser, and that a distributor is AMFI-registered. Past returns do not predict future returns.',
    ],
  },
  {
    id: 'capital-gains',
    title: 'Tax on gains from shares and mutual funds',
    tags: ['capital gains', 'ltcg', 'stcg', 'shares tax', 'mutual fund tax', 'selling stocks', 'buyback'],
    source: { name: 'Income Tax Department', url: 'https://www.incometax.gov.in/' },
    body: [
      'For listed shares and equity mutual funds, gains on holdings kept more than 12 months are long-term: taxed at 12.5% on gains above ₹1,25,000 in a financial year. Gains on holdings kept 12 months or less are short-term and taxed at 20%. Budget 2026 left these rates unchanged for FY 2026-27.',
      'Debt mutual fund units bought on or after 1 April 2023 are taxed at your slab rate whatever the holding period. From 1 April 2026, proceeds from share buybacks are taxed as capital gains rather than as dividends.',
      'Capital gains are taxed separately from slab income, and the new-regime rebate does not cover them.',
    ],
  },
  {
    id: 'fixed-deposits',
    title: 'Fixed and recurring deposits',
    tags: ['fd', 'fixed deposit', 'rd', 'recurring deposit', 'bank deposit', 'tds on interest', 'form 15g', '15h'],
    source: { name: 'RBI', url: 'https://www.rbi.org.in/' },
    body: [
      'A fixed deposit locks a lump sum for a chosen term at a fixed rate; a recurring deposit takes a fixed amount every month. Both are predictable and suit short-term goals and part of an emergency fund. Breaking an FD early usually costs a penalty on the rate.',
      'FD interest is added to your income and taxed at your slab rate. Banks deduct TDS once yearly interest crosses a threshold; if your total income is below the taxable limit you can submit Form 15G (or 15H for senior citizens) to avoid the deduction.',
      'Deposits are insured by DICGC up to ₹5,00,000 per depositor per bank, so spreading large amounts across banks limits risk.',
    ],
  },
  {
    id: 'deposit-insurance',
    title: 'Is my bank money insured? (DICGC)',
    tags: ['dicgc', 'deposit insurance', 'bank failure', 'bank safe', '5 lakh', 'savings account safety'],
    source: { name: 'DICGC', url: 'https://www.dicgc.org.in/' },
    body: [
      'The Deposit Insurance and Credit Guarantee Corporation (an RBI subsidiary) insures deposits in banks up to ₹5,00,000 per depositor per bank, covering principal and interest together. The limit has been unchanged since February 2020.',
      'It covers savings, current, fixed and recurring deposits in commercial banks, small finance banks, payments banks and most co-operative banks. Balances in different branches of the same bank are added together; deposits in different banks are insured separately.',
      'Mutual funds, shares, insurance policies and money in wallets are not bank deposits and are not covered.',
    ],
  },
  {
    id: 'small-savings-schemes',
    title: 'Post office small savings schemes',
    tags: ['nsc', 'kvp', 'sukanya samriddhi', 'ssy', 'scss', 'post office', 'small savings', 'government schemes'],
    source: { name: 'National Savings Institute', url: 'https://www.nsiindia.gov.in/' },
    body: [
      'Government small savings schemes have rates reset every quarter. For October to December 2026: Sukanya Samriddhi Yojana 8.2%, National Savings Certificate 7.7%, Kisan Vikas Patra 7.5% (doubles money in 115 months), and PPF 7.1%; all unchanged from the previous quarter.',
      'Sukanya Samriddhi is for a girl child under 10 and gets the old-regime deduction with tax-free interest. NSC deposits qualify for the deduction but its interest is taxable. The Senior Citizens\' Savings Scheme pays quarterly interest to people aged 60 and above.',
      'They are backed by the government, so the risk is low, but money is locked for years. Check the current quarter\'s rate before opening one.',
    ],
  },
  {
    id: 'credit-card-interest',
    title: 'Credit cards: minimum due and interest',
    tags: ['credit card', 'minimum due', 'interest', 'credit card debt', 'revolving', 'late fee', 'cc bill'],
    source: { name: 'RBI Master Direction on credit cards', url: 'https://www.rbi.org.in/' },
    body: [
      'Paying only the minimum amount due avoids a late fee but not interest. Whatever you leave unpaid is charged interest, commonly around 3% to 3.75% a month, which is more than 40% a year, and new purchases usually lose their interest-free period until the balance is cleared.',
      'Pay the total amount due every month. If you cannot, pay as much as possible and stop using the card until it is cleared; converting the balance to an EMI or a cheaper personal loan can cost less than revolving.',
      'Cash withdrawals on a credit card attract interest from day one plus a fee. Late payments are reported to credit bureaus and lower your credit score.',
    ],
  },
  {
    id: 'credit-score',
    title: 'Credit score and credit report',
    tags: ['credit score', 'cibil', 'credit report', 'experian', 'equifax', 'crif', 'loan approval', 'utilisation'],
    source: { name: 'RBI', url: 'https://www.rbi.org.in/' },
    body: [
      'A credit score (typically 300 to 900) summarises how you have handled loans and cards. Lenders use it to approve loans and set rates. India has four credit bureaus: TransUnion CIBIL, Experian, Equifax and CRIF High Mark. You can get a free full credit report once a year from each.',
      'What helps: paying every EMI and card bill on time, keeping card usage well below the limit (around 30% or less is a common guideline), keeping old accounts open, and not applying for many loans in a short period.',
      'Check your report for loans you never took and dispute errors with the bureau. Buy-now-pay-later and small app loans are also credit and appear on the report.',
    ],
  },
  {
    id: 'upi-safety',
    title: 'Staying safe on UPI',
    tags: ['upi', 'upi pin', 'fraud', 'scam', 'collect request', 'qr code', 'otp', 'cyber fraud', '1930'],
    source: { name: 'NPCI', url: 'https://www.npci.org.in/' },
    body: [
      'You never need to enter your UPI PIN or scan a QR code to receive money. A PIN request or QR code from someone who says they are sending you money is a scam. Never share your PIN or OTP, and do not install screen-sharing apps at a caller\'s request.',
      'Check the name shown before approving any payment or collect request. Banks and UPI apps never ask for your PIN over a call, message or link.',
      'If you are defrauded, report it immediately: call the national cyber crime helpline 1930 or file a complaint at cybercrime.gov.in, and inform your bank. Under RBI rules, if an unauthorised transaction happened through no fault of yours and you report it within three working days, your liability is zero.',
    ],
  },
  {
    id: 'digital-loans',
    title: 'Loan apps and buy-now-pay-later',
    tags: ['loan app', 'instant loan', 'digital lending', 'bnpl', 'pay later', 'harassment', 'sachet', 'personal loan'],
    source: { name: 'RBI Sachet portal', url: 'https://sachet.rbi.org.in/' },
    body: [
      'Borrow only from banks or RBI-registered NBFCs. Under RBI\'s digital lending rules the lender must give a Key Fact Statement showing the annual percentage rate (APR) and all fees before you sign, disburse directly to your account, and offer a cooling-off period to exit the loan.',
      'Apps may not access your contacts or photos, and recovery agents may not harass you or your contacts. Report unregistered lenders or harassment on RBI\'s Sachet portal and to the police.',
      'Buy-now-pay-later is a loan: missed payments carry fees and hurt your credit score. Small amounts across several apps add up quickly.',
    ],
  },
  {
    id: 'health-insurance',
    title: 'Health insurance before investing',
    tags: ['health insurance', 'mediclaim', 'family floater', 'hospital bill', 'insurance cover', 'irdai', 'waiting period'],
    source: { name: 'IRDAI', url: 'https://www.irdai.gov.in/' },
    body: [
      'A single hospital stay can wipe out years of savings, so personal health insurance usually comes before investing. Employer cover helps but ends when you leave the job, so a personal policy, even a basic one, adds safety.',
      'A family floater shares one sum insured across the family. Check waiting periods for pre-existing conditions, room-rent limits, co-payment clauses and the insurer\'s claim settlement record; a super top-up policy can raise cover cheaply.',
      'Premiums are deductible in the old regime (80D). Disclose health conditions honestly on the proposal form; non-disclosure is a common reason claims are rejected.',
    ],
  },
  {
    id: 'term-insurance',
    title: 'Term life insurance',
    tags: ['term insurance', 'life insurance', 'endowment', 'ulip', 'cover amount', 'dependents'],
    source: { name: 'IRDAI', url: 'https://www.irdai.gov.in/' },
    body: [
      'Term insurance pays a lump sum to your family if you die during the policy term, and nothing otherwise. Because it carries no investment component it gives the most cover per rupee of premium. It matters if someone depends on your income or you have large loans.',
      'A common rule of thumb is cover of 10 to 15 times annual income plus outstanding loans. Premiums are lower when you buy young and stay fixed for the term.',
      'Endowment and money-back plans mix insurance with low-return savings; for most people separate term cover plus separate investments works out better. Without dependents, life cover is usually not urgent.',
    ],
  },
  {
    id: 'paying-off-debt',
    title: 'Paying off debt: which loan first',
    tags: ['debt', 'loan repayment', 'avalanche', 'snowball', 'prepay', 'emi', 'high interest debt', 'karz'],
    source: { name: 'RBI Financial Education', url: 'https://www.rbi.org.in/FinancialEducation/' },
    body: [
      'List every debt with its interest rate and minimum payment. Always pay all minimums, then put any extra money toward one debt at a time.',
      'The avalanche method targets the highest interest rate first (usually credit cards, then personal loans) and costs the least overall. The snowball method clears the smallest balance first for quick wins, which some people find easier to stick with.',
      'Prepaying a high-interest loan is a guaranteed return equal to its rate. Low-rate loans such as home loans can sensibly run their course while you invest. Avoid taking new debt while repaying.',
    ],
  },
  {
    id: 'first-salary',
    title: 'Making sense of your first salary',
    tags: ['first job', 'payslip', 'salary slip', 'ctc', 'in hand salary', 'form 16', 'tds', 'professional tax', 'hra'],
    source: { name: 'Income Tax Department', url: 'https://www.incometax.gov.in/' },
    body: [
      'CTC is not take-home pay. A payslip shows earnings (basic, HRA, special allowance) minus deductions: your EPF contribution, professional tax in some states, and TDS, the income tax your employer deducts each month based on the regime you declared.',
      'Declare your tax regime and any investment proofs to your employer early in the year to get TDS right. At year end your employer issues Form 16, which you use to file your return.',
      'A good first-salary routine: automatic transfer to savings on payday, build an emergency fund, get health cover, then start investing for longer goals.',
    ],
  },
  {
    id: 'house-rent-allowance',
    title: 'Rent and HRA exemption',
    tags: ['hra', 'house rent allowance', 'rent receipts', 'landlord pan', 'rent tax benefit'],
    source: { name: 'Income Tax Department', url: 'https://www.incometax.gov.in/' },
    body: [
      'HRA exemption is available only in the old regime. The exempt amount is the lowest of: the HRA you receive, rent paid minus 10% of salary, and 50% of salary in metro cities or 40% elsewhere (salary here means basic plus DA).',
      'Keep rent receipts and a rental agreement. If rent is more than ₹1,00,000 a year your employer will ask for the landlord\'s PAN.',
      'In the new regime HRA is fully taxable, so whether HRA tips the balance toward the old regime depends on your rent and other deductions.',
    ],
  },
  {
    id: 'gold',
    title: 'Ways to hold gold',
    tags: ['gold', 'gold etf', 'digital gold', 'sovereign gold bond', 'jewellery', 'gold investment'],
    source: { name: 'SEBI Investor Website', url: 'https://investor.sebi.gov.in/' },
    body: [
      'Gold is commonly held as a small part of savings for diversification. Jewellery carries making charges and purity risk, so it is an expensive way to invest.',
      'Gold ETFs and gold mutual funds are regulated by SEBI, track the gold price and can be bought in small amounts. Existing sovereign gold bonds pay interest and are government-backed.',
      '"Digital gold" sold through payment apps is not regulated by SEBI or RBI, so investor protections that apply to ETFs do not apply to it.',
    ],
  },
];
