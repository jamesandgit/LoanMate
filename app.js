/* ============================================================
   LoanMate — calculation engine + UI logic
   One simulation engine powers the entire Loan tab: hero figure,
   savings, chart, and schedule always agree.
   ============================================================ */

const fmt = new Intl.NumberFormat('en-AU', {
  style: 'currency', currency: 'AUD', maximumFractionDigits: 0
});
const fmt2 = new Intl.NumberFormat('en-AU', {
  style: 'currency', currency: 'AUD', maximumFractionDigits: 2
});
const pct = (n) => `${(n * 100).toFixed(2)}%`;

/* ---------- Help tooltips (tap-to-toggle on touch devices) ---------- */
document.addEventListener('click', (e) => {
  const t = e.target.closest('.help');
  document.querySelectorAll('.help.open').forEach(h => { if (h !== t) h.classList.remove('open'); });
  if (t) {
    e.preventDefault();
    t.classList.toggle('open');
  }
});

/* ---------- Tab switching ---------- */
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.tab;
    document.querySelectorAll('.tab').forEach(t => {
      t.classList.toggle('active', t === btn);
      t.setAttribute('aria-selected', t === btn ? 'true' : 'false');
    });
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === target));
    SHARE.setTab(target);
    updateMiniBar();
  });
});
document.querySelectorAll('.tab').forEach(t =>
  t.setAttribute('aria-selected', t.classList.contains('active') ? 'true' : 'false'));

/* ============================================================
   URL SHARE — serialize all inputs into the # hash so scenarios
   can be linked / bookmarked. Legacy params from the pre-merge
   tabs (rep-/po-/el-/bd-) are translated so old links keep working.
   ============================================================ */
const SHARE = (() => {
  const FIELDS = [
    'ln-amount','ln-rate','ln-rate2','ln-term','ln-term-months','ln-payment','ln-extra',
    'ln-offset','ln-io-years','ln-io-months','ln-start','ln-prop-value',
    'ln-charge','ln-days',
    'sd-price','sd-state','sd-sa-prop',
    'sd-cost-deposit','sd-cost-fees','sd-cost-convey',
    'bp-income','bp-income2','bp-expenses','bp-debts','bp-cards','bp-deps','bp-rate','bp-term','bp-term-months',
    'lmi-price','lmi-deposit'
  ];
  const CHECKBOXES = ['ln-offset-end', 'sd-cost-newhome', 'sd-cost-fhog', 'sd-cost-scheme', 'bp-help', 'bp-help2', 'sd-foreign'];
  // Old per-tab params -> unified Loan params (first writer wins)
  const LEGACY = {
    'el-amount': 'ln-amount', 'po-balance': 'ln-amount', 'rep-amount': 'ln-amount', 'bd-amount': 'ln-amount',
    'el-rate': 'ln-rate', 'po-rate': 'ln-rate', 'rep-rate': 'ln-rate', 'bd-rate': 'ln-rate',
    'rep-rate2': 'ln-rate2',
    'el-term-years': 'ln-term', 'rep-term': 'ln-term', 'bd-term': 'ln-term',
    'el-term-months': 'ln-term-months', 'rep-term-months': 'ln-term-months', 'bd-term-months': 'ln-term-months',
    'el-payment': 'ln-payment', 'po-payment': 'ln-payment',
    'el-offset': 'ln-offset', 'po-offset': 'ln-offset', 'rep-offset': 'ln-offset', 'bd-offset': 'ln-offset',
    'po-extra': 'ln-extra', 'rep-extra': 'ln-extra', 'bd-extra': 'ln-extra',
    'po-charge': 'ln-charge', 'po-days': 'ln-days',
    'el-start': 'ln-start', 'el-io-years': 'ln-io-years', 'el-io-months': 'ln-io-months',
    'el-prop-value': 'ln-prop-value',
    'el-offset-end': 'ln-offset-end',
    'elExtras': 'lnExtras', 'elRates': 'lnRates',
    'elFreq': 'lnFreq', 'poFreq': 'lnFreq', 'repFreq': 'lnFreq',
    'elType': 'lnType', 'repType': 'lnPtype', 'bdView': 'lnView'
  };
  const LEGACY_TABS = { repayments: 'loan', payoff: 'loan', myloan: 'loan', breakdown: 'loan' };
  let suppress = false;

  function serialize() {
    const params = new URLSearchParams();
    FIELDS.forEach(id => {
      const el = document.getElementById(id);
      if (!el || el.value === '' || el.value == null) return;
      params.set(id, el.classList.contains('money') ? String(parseMoney(el.value)) : el.value);
    });
    CHECKBOXES.forEach(id => {
      const el = document.getElementById(id);
      if (el) params.set(id, el.checked ? '1' : '0');
    });
    const cmp = document.getElementById('ln-compare-section');
    if (cmp && cmp.open) params.set('cmpOpen', '1');
    const cost = document.getElementById('sd-cost-section');
    if (cost && cost.open) params.set('costOpen', '1');
    params.set('lnFreq', lnFreq);
    params.set('lnType', lnType);
    params.set('lnPtype', lnPtype);
    params.set('lnView', lnView);
    params.set('sdBuyer', sdBuyer);
    params.set('sdSaProp', sdSaProp);
    params.set('bpHousehold', bpHousehold);
    if (lnExtras.length > 0) params.set('lnExtras', JSON.stringify(lnExtras));
    if (lnRates.length > 0)  params.set('lnRates',  JSON.stringify(lnRates));
    const active = document.querySelector('.tab.active');
    if (active) params.set('tab', active.dataset.tab);
    return params.toString();
  }

  function updateHash() {
    if (suppress) return;
    history.replaceState(null, '', '#' + serialize());
  }

  function hydrate() {
    if (!location.hash || location.hash.length < 2) return;
    suppress = true;
    try {
      const params = new URLSearchParams(location.hash.slice(1));
      // Translate legacy links from the pre-merge tabs
      Object.entries(LEGACY).forEach(([oldKey, newKey]) => {
        if (params.has(oldKey) && !params.has(newKey)) params.set(newKey, params.get(oldKey));
      });
      if (params.has('tab') && LEGACY_TABS[params.get('tab')]) {
        params.set('tab', LEGACY_TABS[params.get('tab')]);
      }
      // A Payoff link implies an existing loan
      if (!params.has('lnType') && params.has('po-balance')) params.set('lnType', 'existing');

      FIELDS.forEach(id => {
        if (params.has(id)) {
          const el = document.getElementById(id);
          if (el) el.value = params.get(id);
        }
      });
      formatAllMoney();
      CHECKBOXES.forEach(id => {
        if (params.has(id)) {
          const el = document.getElementById(id);
          if (el) el.checked = params.get(id) === '1';
        }
      });
      if (params.get('cmpOpen') === '1') {
        const cmp = document.getElementById('ln-compare-section');
        if (cmp) cmp.open = true;
      }
      if (params.get('costOpen') === '1') {
        const cost = document.getElementById('sd-cost-section');
        if (cost) cost.open = true;
      }
      if (params.has('lnExtras')) {
        try { lnExtras = JSON.parse(params.get('lnExtras')) || []; } catch { lnExtras = []; }
        renderEventList('ln-extras-list', lnExtras, 'extra');
      }
      if (params.has('lnRates')) {
        try { lnRates = JSON.parse(params.get('lnRates')) || []; } catch { lnRates = []; }
        renderEventList('ln-rates-list', lnRates, 'rate');
      }
      if (params.has('lnType'))  clickSeg('#loan', 'data-ltype',  params.get('lnType'));
      if (params.has('lnFreq'))  clickSeg('#loan', 'data-lfreq',  params.get('lnFreq'));
      if (params.has('lnPtype')) clickSeg('#loan', 'data-lptype', params.get('lnPtype'));
      if (params.has('lnView'))  clickSeg('#loan', 'data-lview',  params.get('lnView'));
      if (params.has('sdBuyer')) clickSeg('#stamp', 'data-buyer', params.get('sdBuyer'));
      if (params.has('sdSaProp')) {
        const prop = document.getElementById('sd-sa-prop');
        if (prop && ['established', 'new', 'offplan', 'vacant'].includes(params.get('sdSaProp'))) {
          prop.value = params.get('sdSaProp');
          sdSaProp = prop.value;
        }
      } else if (params.has('sd-sa-prop')) {
        sdSaProp = document.getElementById('sd-sa-prop').value;
      }
      if (params.has('bpHousehold')) clickSeg('#borrow', 'data-household', params.get('bpHousehold'));
      if (params.has('tab')) {
        const tabBtn = document.querySelector(`.tab[data-tab="${params.get('tab')}"]`);
        if (tabBtn) tabBtn.click();
      }
    } finally {
      suppress = false;
    }
  }

  function clickSeg(scope, attr, val) {
    const btn = document.querySelector(`${scope} [${attr}="${val}"]`);
    if (btn) btn.click();
  }

  function setTab(_id) { updateHash(); }

  async function copyLink() {
    const url = location.origin + location.pathname + '#' + serialize();
    try {
      await navigator.clipboard.writeText(url);
      flashToast('Link copied to clipboard');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); flashToast('Link copied'); }
      catch { flashToast('Could not copy — copy the URL bar'); }
      document.body.removeChild(ta);
    }
    const btn = document.getElementById('share-btn');
    btn.classList.add('copied');
    setTimeout(() => btn.classList.remove('copied'), 1200);
  }

  function flashToast(msg) {
    let t = document.querySelector('.share-toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'share-toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  let debounce;
  document.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(updateHash, 250);
  });

  document.getElementById('share-btn').addEventListener('click', copyLink);

  return { hydrate, updateHash, setTab };
})();

/* ---------- Generic helpers ---------- */
function pmt(principal, annualRate, years, periodsPerYear = 12) {
  const r = annualRate / periodsPerYear;
  const n = years * periodsPerYear;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

/**
 * Standard amortisation at a fixed payment frequency (nominal rate / periods).
 * Used to explain lender fortnightly/weekly debits, which are monthly/2 or
 * monthly/4 — 26 or 52 of those equal 13 monthly repayments a year.
 */
function amortisePeriods(principal, annualRate, payment, periodsPerYear) {
  const r = annualRate / periodsPerYear;
  let balance = principal;
  let interest = 0;
  let periods = 0;
  const cap = Math.ceil(periodsPerYear * 100);
  while (balance > 0.01 && periods < cap) {
    periods++;
    const intThis = balance * r;
    if (payment <= intThis + 1e-6) return { periods, interest, unpaid: true };
    let pay = payment;
    if (intThis + balance <= pay) pay = intThis + balance;
    interest += intThis;
    balance -= (pay - intThis);
  }
  return { periods, interest, unpaid: balance > 0.01 };
}

/**
 * Compare a full-term monthly loan with the lender shortcut of debiting
 * monthly/2 each fortnight or monthly/4 each week. Interest during an
 * interest-only period is the same either way (balance unchanged); the
 * saving is earned in the principal-and-interest phase.
 */
function frequencyComparison(amount, annualRate, termMonths, ioMonths, freq) {
  const io = Math.max(0, Math.min(ioMonths || 0, termMonths - 1));
  const amortYears = Math.max(1 / 12, (termMonths - io) / 12);
  const monthlyPay = pmt(amount, annualRate, amortYears, 12);
  const ppy = freq === 'weekly' ? 52 : 26;
  const lenderPay = monthlyPay / (freq === 'weekly' ? 4 : 2);
  const truePay = pmt(amount, annualRate, amortYears, ppy);
  const base = amortisePeriods(amount, annualRate, monthlyPay, 12);
  const accel = amortisePeriods(amount, annualRate, lenderPay, ppy);
  const ioInterest = io * amount * annualRate / 12;
  const baseMonths = io + base.periods;
  const accelMonths = io + Math.round(accel.periods / ppy * 12);
  return {
    monthlyPay, lenderPay, truePay, ppy,
    baseMonths, baseInterest: base.interest + ioInterest,
    accelMonths, accelInterest: accel.interest + ioInterest,
    unpaid: base.unpaid || accel.unpaid
  };
}

function formatMonths(m) {
  if (!isFinite(m) || m <= 0) return '—';
  let y = Math.floor(m / 12);
  let mo = Math.round(m - y * 12);
  if (mo === 12) { y += 1; mo = 0; }  // carry: avoid "1 yr 12 mo"
  if (y === 0) return `${mo} mo`;
  if (mo === 0) return `${y} yr`;
  return `${y} yr ${mo} mo`;
}

function parseYearMonth(str) {
  if (!str) return null;
  const [y, m] = str.split('-').map(Number);
  if (!y || !m) return null;
  return { y, m };
}
function monthsBetween(from, to) {
  if (!from || !to) return 0;
  return (to.y - from.y) * 12 + (to.m - from.m);
}
function currentYM() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

/* ============================================================
   LOAN — unified calculator (new + existing), event-driven.
   ============================================================ */
let lnFreq = 'monthly';
let lnType = 'new';           // 'new' | 'existing'
let lnPtype = 'pi';           // 'pi' | 'io' (quick toggle, new mode)
let lnView = 'yearly';        // schedule granularity
let lnExtras = [];            // [{date:'2026-07', amount:500, freq:'monthly'}]
let lnRates = [];             // [{date:'2027-01', rate:5.5}]

/* ---------- Segmented controls ---------- */
function setLnFreq(f) {
  lnFreq = f;
  document.querySelectorAll('[data-lfreq]').forEach(b =>
    b.classList.toggle('active', b.dataset.lfreq === f));
  const word = f === 'monthly' ? '/ month' : f === 'fortnightly' ? '/ fortnight' : '/ week';
  document.getElementById('ln-freq-label').textContent = lnType === 'new' ? word : '';
  document.getElementById('ln-pay-label').textContent = word;
  calcLoan();
}
document.querySelectorAll('[data-lfreq]').forEach(btn => {
  btn.addEventListener('click', () => setLnFreq(btn.dataset.lfreq));
});

document.querySelectorAll('#loan [data-ltype]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#loan [data-ltype]').forEach(b => b.classList.toggle('active', b === btn));
    lnType = btn.dataset.ltype;
    updateLoanModeUI();
    calcLoan();
  });
});

document.querySelectorAll('#loan [data-lptype]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#loan [data-lptype]').forEach(b => b.classList.toggle('active', b === btn));
    lnPtype = btn.dataset.lptype;
    calcLoan();
  });
});

document.querySelectorAll('#loan [data-lview]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#loan [data-lview]').forEach(b => b.classList.toggle('active', b === btn));
    lnView = btn.dataset.lview;
    calcLoan();
  });
});

function setLoanCardVisible(id, visible) {
  const el = document.getElementById(id);
  if (el) el.style.display = visible ? '' : 'none';
}

function updateLoanModeUI() {
  const isNew = lnType === 'new';
  document.getElementById('ln-term-wrap').style.display   = isNew ? '' : 'none';
  document.getElementById('ln-start-wrap').style.display  = isNew ? '' : 'none';
  document.getElementById('ln-ptype-wrap').style.display  = isNew ? '' : 'none';
  document.getElementById('ln-freq-wrap').style.display   = isNew ? 'none' : '';
  setLoanCardVisible('ln-term-card', isNew);
  setLoanCardVisible('ln-start-card', isNew);
  setLoanCardVisible('ln-ptype-card', isNew);
  setLoanCardVisible('ln-freq-card', !isNew);
  document.getElementById('ln-hero-pills').style.display  = isNew ? '' : 'none';
  document.getElementById('ln-verifier-section').style.display = isNew ? 'none' : '';
  document.getElementById('ln-amount-label').textContent  = isNew ? 'Loan amount' : 'Current balance';
  document.getElementById('ln-amount-card-label').textContent = isNew ? 'Loan amount' : 'Current balance';
  document.getElementById('ln-payment-label').textContent = isNew ? 'Repayment override' : 'Repayment amount';
  document.getElementById('ln-payment-card-label').textContent = isNew ? 'Repayment override' : 'Repayment amount';
  document.getElementById('ln-pay-label').hidden = isNew;
  const pay = document.getElementById('ln-payment');
  pay.placeholder = isNew ? 'Auto-calculated' : 'e.g. 3,500';
  document.getElementById('ln-hero-label').textContent = isNew ? 'Repayment' : 'Time remaining';
  const word = lnFreq === 'monthly' ? '/ month' : lnFreq === 'fortnightly' ? '/ fortnight' : '/ week';
  document.getElementById('ln-freq-label').textContent = isNew ? word : '';
  heroAnim.last['ln-hero'] = null;   // don't animate across mode switches
  syncInputCards();
}

/* ---------- Event lists (dated extras + rate changes) ---------- */
function renderEventList(listId, items, kind) {
  const root = document.getElementById(listId);
  const todayYM = currentYM();
  root.innerHTML = items.map((it, idx) => {
    if (kind === 'extra') {
      return `<div class="event-item" data-idx="${idx}" data-kind="extra">
        <input type="month" value="${it.date || todayYM}" data-prop="date" aria-label="Date">
        <input type="number" inputmode="decimal" value="${it.amount || 0}" placeholder="Amount $" data-prop="amount" aria-label="Amount">
        <select data-prop="freq" aria-label="Frequency">
          <option value="once" ${it.freq === 'once' ? 'selected' : ''}>One-off</option>
          <option value="weekly" ${it.freq === 'weekly' ? 'selected' : ''}>Weekly</option>
          <option value="fortnightly" ${it.freq === 'fortnightly' ? 'selected' : ''}>Fortnightly</option>
          <option value="monthly" ${(!it.freq || it.freq === 'monthly') ? 'selected' : ''}>Monthly</option>
          <option value="yearly" ${it.freq === 'yearly' ? 'selected' : ''}>Yearly</option>
        </select>
        <button type="button" class="remove-event" aria-label="Remove">×</button>
      </div>`;
    }
    return `<div class="event-item" data-idx="${idx}" data-kind="rate">
      <input type="month" value="${it.date || todayYM}" data-prop="date" aria-label="Date">
      <div class="input-suffix" style="grid-column: span 2;">
        <input type="number" inputmode="decimal" step="0.01" value="${it.rate || ''}" placeholder="New rate" data-prop="rate" aria-label="Rate">
        <span>%</span>
      </div>
      <button type="button" class="remove-event" aria-label="Remove">×</button>
    </div>`;
  }).join('');
  const countId = kind === 'extra' ? 'ln-extras-count' : 'ln-rates-count';
  const chip = document.getElementById(countId);
  if (items.length > 0) { chip.hidden = false; chip.textContent = items.length; }
  else { chip.hidden = true; }
}

document.querySelectorAll('#loan .add-event').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.action === 'add-extra') {
      lnExtras.push({ date: currentYM(), amount: 500, freq: 'monthly' });
      renderEventList('ln-extras-list', lnExtras, 'extra');
    } else {
      lnRates.push({ date: currentYM(), rate: '' });
      renderEventList('ln-rates-list', lnRates, 'rate');
    }
    calcLoan();
    SHARE.updateHash();
  });
});

document.getElementById('loan').addEventListener('input', (e) => {
  const item = e.target.closest('.event-item');
  if (!item) return;
  const idx = +item.dataset.idx;
  const kind = item.dataset.kind;
  const prop = e.target.dataset.prop;
  const arr = kind === 'extra' ? lnExtras : lnRates;
  if (!arr[idx]) return;
  arr[idx][prop] = prop === 'amount' || prop === 'rate' ? +e.target.value || '' : e.target.value;
  calcLoan();
});
document.getElementById('loan').addEventListener('click', (e) => {
  const btn = e.target.closest('.remove-event');
  if (!btn) return;
  const item = btn.closest('.event-item');
  const idx = +item.dataset.idx;
  const kind = item.dataset.kind;
  if (kind === 'extra') { lnExtras.splice(idx, 1); renderEventList('ln-extras-list', lnExtras, 'extra'); }
  else { lnRates.splice(idx, 1); renderEventList('ln-rates-list', lnRates, 'rate'); }
  calcLoan();
  SHARE.updateHash();
});

/* ---------- Core simulator (event-driven, monthly cadence) ---------- */
/**
 * @param opts {
 *   amount, baseRate, termMonths, ioMonths,
 *   offset, endWhenOffset,
 *   overridePay,           // monthly equivalent; 0 = auto from term
 *   extras: [{date,amount,freq}], rateChanges: [{date,rate}],
 *   startYM                // { y, m } — anchors event dates to month indices
 * }
 */
function simulateScenario(opts) {
  const rows = [];
  let balance = opts.amount;
  let cumInterest = 0;
  let month = 0;
  let neverPays = false;
  const totalMonths = opts.termMonths;
  const ioMonths = opts.ioMonths || 0;
  const safetyCap = totalMonths + 720;

  const extrasByMonth = (m) => {
    let sum = 0;
    opts.extras.forEach(ev => {
      if (!ev.amount) return;
      const evDate = parseYearMonth(ev.date);
      // Blank/unparseable date = active from the start of the simulation
      const evMonth = evDate ? Math.max(1, monthsBetween(opts.startYM, evDate) + 1) : 1;
      if (evMonth > m) return;
      if (ev.freq === 'once') {
        if (evMonth === m) sum += +ev.amount;
      } else if (ev.freq === 'monthly') {
        sum += +ev.amount;
      } else if (ev.freq === 'fortnightly') {
        sum += +ev.amount * 26 / 12;
      } else if (ev.freq === 'weekly') {
        sum += +ev.amount * 52 / 12;
      } else if (ev.freq === 'yearly') {
        if ((m - evMonth) % 12 === 0) sum += +ev.amount;
      }
    });
    return sum;
  };

  const sortedChanges = opts.rateChanges
    .filter(c => c.rate)
    .map(c => {
      const d = parseYearMonth(c.date);
      return { month: d ? Math.max(1, monthsBetween(opts.startYM, d) + 1) : 1, rate: +c.rate / 100 };
    })
    .sort((a, b) => a.month - b.month);

  let currentRate = opts.baseRate;
  let amortPay = opts.overridePay > 0
    ? opts.overridePay
    : pmt(opts.amount, opts.baseRate, (totalMonths - ioMonths) / 12, 12);

  while (balance > 0.01 && month < safetyCap) {
    month++;

    const change = sortedChanges.find(c => c.month === month);
    if (change) {
      currentRate = change.rate;
      if (month > ioMonths && opts.overridePay <= 0) {
        amortPay = pmt(balance, currentRate, Math.max(1, totalMonths - month + 1) / 12, 12);
      }
    }

    const interestBase = Math.max(balance - opts.offset, 0);
    // Same monthly rate the repayment formula uses (rate / 12), so a loan
    // with no offset and no extras finishes on its term. A partial offset
    // reduces the balance interest is charged on.
    const interest = interestBase * (currentRate / 12);
    const extraThisMonth = extrasByMonth(month);

    if (opts.endWhenOffset && opts.offset >= balance) break;

    let payment, principal;
    if (month <= ioMonths) {
      payment = interest + extraThisMonth;
      principal = Math.min(extraThisMonth, balance);
    } else {
      payment = amortPay + extraThisMonth;
      principal = payment - interest;
      if (principal <= 0) {
        rows.push({ month, payment, interest, principal: 0, balance, rate: currentRate });
        neverPays = true;
        break;
      }
      if (principal > balance) {
        principal = balance;
        payment = interest + principal;
      }
    }
    balance -= principal;
    cumInterest += interest;
    rows.push({ month, payment, interest, principal, balance, rate: currentRate });
    if (balance <= 0.01) break;
  }
  const unpaid = neverPays || (month >= safetyCap && balance > 0.01);
  return { rows, cumInterest, monthsToPayoff: rows.length, unpaid };
}

function simTotals(sim) {
  const paid = sim.rows.reduce((s, r) => s + r.payment, 0);
  return { paid, interest: sim.cumInterest, principal: Math.max(paid - sim.cumInterest, 0) };
}

/* ---------- Loan calc entry point ---------- */
function calcLoan() {
  const isNew  = lnType === 'new';
  const amount = num('ln-amount');
  const rate   = (+document.getElementById('ln-rate').value || 0) / 100;
  const termY  = +document.getElementById('ln-term').value || 0;
  const termM  = +document.getElementById('ln-term-months').value || 0;
  const termMonths = isNew ? Math.max(1, termY * 12 + termM) : 720;
  const payment = num('ln-payment');
  const extra   = num('ln-extra');
  const offset  = num('ln-offset');
  const endWhenOffset = document.getElementById('ln-offset-end').checked;
  const ioY = +document.getElementById('ln-io-years').value || 0;
  const ioM = +document.getElementById('ln-io-months').value || 0;
  const ioMonths = Math.min(ioY * 12 + ioM, termMonths - 1);
  const propVal = num('ln-prop-value');
  const startStr = document.getElementById('ln-start').value;
  if (amount <= 0 || rate <= 0) return;

  const ppy = lnFreq === 'monthly' ? 12 : lnFreq === 'fortnightly' ? 26 : 52;
  const rFreq = rate / ppy;
  const monthlyExtra = extra > 0 ? extra * ppy / 12 : 0;
  const monthlyOverride = payment > 0 ? payment * ppy / 12 : 0;
  const hasExtras = monthlyExtra > 0 || lnExtras.some(e => e.amount > 0);

  // Element handles
  const hero = document.getElementById('ln-hero');
  const guard = document.getElementById('ln-guard');
  const payErr = document.getElementById('ln-payment-error');
  const payWrap = document.getElementById('ln-payment').closest('.input-prefix');
  const piWrap = document.getElementById('ln-pi-wrap');
  const projection = document.getElementById('ln-projection');
  const cardsRow1 = document.getElementById('ln-c1').closest('.result-row');
  const cardsRow2 = document.getElementById('ln-c3').closest('.result-row');
  const nowBlock = document.getElementById('ln-now-block');
  const ioNote = document.getElementById('ln-io-note');
  const freqNote = document.getElementById('ln-freq-note');
  const comparePanel = document.getElementById('ln-compare-panel');
  const comparePill = document.getElementById('ln-compare-pill');
  const emptyPrompt = document.getElementById('ln-empty');

  const hideProjection = (v) => {
    piWrap.style.display = v ? 'none' : '';
    projection.style.display = v ? 'none' : '';
    cardsRow1.style.display = v ? 'none' : '';
    cardsRow2.style.display = v ? 'none' : '';
    ['ln-saved-offset', 'ln-saved-extra', 'ln-saved-combined'].forEach(id =>
      document.getElementById(id + '-card').hidden = v || true);
    if (v) { emptyPrompt.hidden = true; nowBlock.hidden = true; comparePanel.hidden = true; comparePill.hidden = true; }
  };

  payErr.hidden = true;
  payWrap.classList.remove('invalid');
  guard.hidden = true;
  ioNote.hidden = true;

  // Existing loan needs a repayment to project anything
  if (!isNew && payment <= 0) {
    hero.textContent = '—';
    hero.dataset.result = '—';
    guard.hidden = false;
    hideProjection(true);
    updateMiniBar();
    return;
  }

  // Interest-only quick answer (new mode)
  if (isNew && lnPtype === 'io') {
    const ioPay = Math.max(amount - offset, 0) * rFreq + extra;
    setMoneyAnimated(hero, ioPay);
    ioNote.hidden = false;
    freqNote.hidden = true;
    hideProjection(true);
    updateMiniBar();
    return;
  }

  // --- Simulate the actual scenario ---
  const startYM = !isNew
    ? { y: new Date().getFullYear(), m: new Date().getMonth() + 1 }
    : (parseYearMonth(startStr) || { y: new Date().getFullYear(), m: new Date().getMonth() + 1 });
  const today = { y: new Date().getFullYear(), m: new Date().getMonth() + 1 };
  const monthsElapsed = isNew && parseYearMonth(startStr)
    ? Math.max(0, monthsBetween(parseYearMonth(startStr), today))
    : 0;

  const combinedExtras = monthlyExtra > 0
    ? [...lnExtras, { date: '', amount: monthlyExtra, freq: 'monthly' }]
    : lnExtras;

  const opts = {
    amount, baseRate: rate, termMonths, ioMonths,
    offset, endWhenOffset,
    overridePay: monthlyOverride,
    extras: combinedExtras, rateChanges: lnRates,
    startYM
  };
  const sim = simulateScenario(opts);

  // Payment can't cover interest → field-level error
  if (sim.unpaid) {
    const minPay = Math.max(amount - offset, 0) * rFreq;
    payErr.textContent = `Too low — ${lnFreq} interest alone is ${fmt2.format(minPay)} on this balance, so the loan would never reduce.`;
    payErr.hidden = false;
    payWrap.classList.add('invalid');
    hero.textContent = '—';
    hero.dataset.result = '—';
    hideProjection(true);
    updateMiniBar();
    return;
  }

  hideProjection(false);
  const totals = simTotals(sim);

  // --- Hero ---
  if (isNew) {
    const displayBase = payment > 0
      ? payment
      : pmt(amount, rate, (termMonths - ioMonths) / 12, ppy);
    setMoneyAnimated(hero, displayBase + extra);
  } else {
    hero.textContent = formatMonths(sim.rows.length);
    hero.dataset.result = hero.textContent;
  }

  // --- Cards ---
  const finishBase = isNew && parseYearMonth(startStr) ? parseYearMonth(startStr) : today;
  const finish = new Date(finishBase.y, finishBase.m - 1, 1);
  finish.setMonth(finish.getMonth() + sim.rows.length);
  const finishStr = sim.rows.length > 0
    ? finish.toLocaleDateString('en-AU', { month: 'short', year: 'numeric' })
    : '—';

  if (isNew) {
    document.getElementById('ln-c1-label').textContent = 'Total interest';
    document.getElementById('ln-c1').textContent = fmt.format(totals.interest);
    document.getElementById('ln-c2-label').textContent = 'Total cost';
    document.getElementById('ln-c2').textContent = fmt.format(totals.paid);
    document.getElementById('ln-c3-label').textContent = 'Loan paid off';
    document.getElementById('ln-c3').textContent = finishStr;
    document.getElementById('ln-c4-label').textContent = 'Actual term';
    document.getElementById('ln-c4').textContent = formatMonths(sim.rows.length);
  } else {
    document.getElementById('ln-c1-label').textContent = 'Interest remaining';
    document.getElementById('ln-c1').textContent = fmt.format(totals.interest);
    document.getElementById('ln-c2-label').textContent = 'Total remaining cost';
    document.getElementById('ln-c2').textContent = fmt.format(totals.paid);
    document.getElementById('ln-c3-label').textContent = 'Finish date';
    document.getElementById('ln-c3').textContent = finishStr;
    document.getElementById('ln-c4-label').textContent = 'Principal remaining';
    document.getElementById('ln-c4').textContent = fmt.format(amount);
  }

  // --- Principal vs interest bar ---
  const split = totals.principal + totals.interest;
  const pShare = split > 0 ? totals.principal / split : 0;
  document.getElementById('ln-pi-principal').style.width = (pShare * 100).toFixed(1) + '%';
  document.getElementById('ln-pi-interest').style.width = ((1 - pShare) * 100).toFixed(1) + '%';
  document.getElementById('ln-pi-plabel').textContent = fmt.format(totals.principal);
  document.getElementById('ln-pi-ilabel').textContent = fmt.format(totals.interest);

  // --- Where you are now (new loan with a past start date) ---
  const showNow = isNew && monthsElapsed > 0;
  nowBlock.hidden = !showNow;
  let currentBalance = amount;
  if (showNow) {
    const sliceEnd = Math.min(monthsElapsed, sim.rows.length);
    let intPaid = 0, prinPaid = 0;
    for (let i = 0; i < sliceEnd; i++) {
      intPaid += sim.rows[i].interest;
      prinPaid += sim.rows[i].principal;
    }
    currentBalance = sliceEnd > 0 ? sim.rows[sliceEnd - 1].balance : amount;
    const pctPaid = Math.min(100, (prinPaid / amount) * 100);
    document.getElementById('ln-current').textContent = fmt.format(Math.round(currentBalance));
    document.getElementById('ln-interest-paid').textContent = fmt.format(intPaid);
    document.getElementById('ln-progress-pct').textContent = pctPaid.toFixed(1) + '%';
    document.getElementById('ln-progress-fill').style.width = pctPaid + '%';
    document.getElementById('ln-progress-time').textContent = `Month ${monthsElapsed} of ${sim.rows.length}`;
  }

  // --- Property tracking ---
  const propRow = document.getElementById('ln-property-row');
  if (propVal > 0) {
    const equity = Math.max(propVal - currentBalance, 0);
    const lvr = currentBalance / propVal;
    document.getElementById('ln-lvr').textContent = (lvr * 100).toFixed(1) + '%';
    document.getElementById('ln-equity').textContent = fmt.format(Math.round(equity));
    propRow.hidden = false;
  } else {
    propRow.hidden = true;
  }

  // --- Savings vs no-offset / no-extras baseline (rate changes kept) ---
  const simBase = simulateScenario({ ...opts, offset: 0, extras: [] });
  const baseTotals = simTotals(simBase);
  const showSaving = (id, show, dInt, dMo) => {
    const card = document.getElementById(id + '-card');
    card.hidden = !show;
    if (show) {
      document.getElementById(id).textContent =
        dMo > 0 ? `${fmt.format(dInt)} · ${formatMonths(dMo)}` : fmt.format(dInt);
    }
  };
  let offInt = 0, offMo = 0, extInt = 0, extMo = 0;
  if (offset > 0) {
    const simOff = simulateScenario({ ...opts, extras: [] });
    offInt = Math.max(0, baseTotals.interest - simOff.cumInterest);
    offMo  = Math.max(0, simBase.rows.length - simOff.rows.length);
  }
  if (hasExtras) {
    const simExt = simulateScenario({ ...opts, offset: 0 });
    extInt = Math.max(0, baseTotals.interest - simExt.cumInterest);
    extMo  = Math.max(0, simBase.rows.length - simExt.rows.length);
  }
  const comboInt = Math.max(0, baseTotals.interest - totals.interest);
  const comboMo  = Math.max(0, simBase.rows.length - sim.rows.length);
  showSaving('ln-saved-offset', offset > 0 && offInt > 0, offInt, offMo);
  showSaving('ln-saved-extra',  hasExtras && extInt > 0, extInt, extMo);
  showSaving('ln-saved-combined', (offset > 0 || hasExtras) && comboInt > 0, comboInt, comboMo);
  emptyPrompt.hidden = (offset > 0 || hasExtras);

  // --- Chart + schedule ---
  document.getElementById('ln-chart-title').textContent =
    isNew ? 'Loan balance over time' : 'Remaining balance from today';
  renderChart(sim, amount);
  renderSchedule(sim);

  // --- Frequency note (new mode, non-monthly) ---
  // Lender "fortnightly" is monthly ÷ 2, and "weekly" is monthly ÷ 4.
  // 26 or 52 of those equal 13 monthly repayments a year, so the loan
  // finishes early. The smaller figure in the hero is the true amortising
  // payment, which runs the full term. Compared with nominal compounding
  // at each frequency (independent of the month-by-month schedule).
  if (isNew && lnFreq !== 'monthly') {
    const label = lnFreq === 'fortnightly' ? 'fortnight' : 'week';
    const split = lnFreq === 'fortnightly' ? 'monthly repayment ÷ 2' : 'monthly repayment ÷ 4';
    const cmp = frequencyComparison(amount, rate, termMonths, ioMonths, lnFreq);
    const baseInt = Math.round(cmp.baseInterest);
    const accelInt = Math.round(cmp.accelInterest);
    const intSaved = Math.max(0, baseInt - accelInt);
    const timeSaved = Math.max(0, cmp.baseMonths - cmp.accelMonths);
    const matchesHero = payment <= 0 && extra <= 0;
    const trueSentence = matchesHero
      ? `The <strong>${fmt2.format(cmp.truePay)}</strong> shown above is the smaller true ${label}ly repayment. It takes the full <strong>${formatMonths(cmp.baseMonths)}</strong> and does not make that extra payment.`
      : `The smaller true ${label}ly repayment is <strong>${fmt2.format(cmp.truePay)}</strong>. It takes the full term and does not make that extra payment.`;
    const aside = (offset > 0 || hasExtras)
      ? ' This comparison is the loan before offset and extra repayments.'
      : '';
    const ioAside = ioMonths > 0 ? ' Both times include the interest-only period.' : '';
    freqNote.hidden = false;
    freqNote.innerHTML =
      `<strong>${lnFreq === 'fortnightly' ? 'Half' : 'A quarter of'} the monthly repayment, every ${label}, is an extra payment.</strong> ` +
      `Lenders often debit <strong>${fmt2.format(cmp.lenderPay)}</strong> (your ${split}). ` +
      `There are ${cmp.ppy} ${label}s in a year, so that is 13 monthly repayments, not 12 — it does not cost the same as paying monthly. ` +
      `On these inputs the loan finishes in <strong>${formatMonths(cmp.accelMonths)}</strong> with <strong>${fmt.format(accelInt)}</strong> interest, ` +
      `instead of <strong>${formatMonths(cmp.baseMonths)}</strong> and <strong>${fmt.format(baseInt)}</strong>. ` +
      `You save <strong>${fmt.format(intSaved)}</strong> and <strong>${formatMonths(timeSaved)}</strong>.` +
      ioAside + ' ' + trueSentence + aside;
  } else {
    freqNote.hidden = true;
  }

  // --- Rate comparison (rate-change events excluded from both sides) ---
  const compareOpen = document.getElementById('ln-compare-section').open;
  const rate2 = (+document.getElementById('ln-rate2').value || 0) / 100;
  if (compareOpen && rate2 > 0) {
    const cmpA = simulateScenario({ ...opts, rateChanges: [] });
    const cmpB = simulateScenario({ ...opts, rateChanges: [], baseRate: rate2 });
    const tA = simTotals(cmpA), tB = simTotals(cmpB);

    document.getElementById('ln-compare-rateA').textContent = (rate * 100).toFixed(2) + '%';
    document.getElementById('ln-compare-rateB').textContent = (rate2 * 100).toFixed(2) + '%';

    let r1A, r1B, r1Label;
    if (isNew) {
      r1Label = 'Repayment';
      const payA = (payment > 0 ? payment : pmt(amount, rate,  (termMonths - ioMonths) / 12, ppy)) + extra;
      const payB = (payment > 0 ? payment : pmt(amount, rate2, (termMonths - ioMonths) / 12, ppy)) + extra;
      r1A = fmt2.format(payA);
      r1B = fmt2.format(payB);
      const payDelta = payB - payA;
      document.getElementById('ln-delta-1-label').textContent =
        'Per ' + (lnFreq === 'monthly' ? 'month' : lnFreq === 'fortnightly' ? 'fortnight' : 'week');
      document.getElementById('ln-delta-pay').textContent =
        Math.abs(payDelta) < 0.005 ? '$0' : (payDelta < 0 ? '−' : '+') + fmt2.format(Math.abs(payDelta));
    } else {
      r1Label = 'Time left';
      r1A = formatMonths(cmpA.rows.length);
      r1B = formatMonths(cmpB.rows.length);
      const moDelta = cmpB.rows.length - cmpA.rows.length;
      document.getElementById('ln-delta-1-label').textContent = 'Time difference';
      document.getElementById('ln-delta-pay').textContent =
        moDelta === 0 ? '0 mo' : (moDelta < 0 ? '−' : '+') + formatMonths(Math.abs(moDelta));
    }
    document.getElementById('ln-compare-r1-label').textContent = r1Label;
    document.getElementById('ln-compare-r1-labelB').textContent = r1Label;
    document.getElementById('ln-compare-payA').textContent = r1A;
    document.getElementById('ln-compare-payB').textContent = r1B;
    document.getElementById('ln-compare-intA').textContent = fmt.format(tA.interest);
    document.getElementById('ln-compare-intB').textContent = fmt.format(tB.interest);
    document.getElementById('ln-compare-costA').textContent = fmt.format(tA.paid);
    document.getElementById('ln-compare-costB').textContent = fmt.format(tB.paid);

    const bankA = document.getElementById('ln-compare-bankA');
    const bankB = document.getElementById('ln-compare-bankB');
    bankA.classList.remove('winner');
    bankB.classList.remove('winner');
    const cheaperIsB = tB.interest < tA.interest;
    if (cheaperIsB) bankB.classList.add('winner');
    else if (tA.interest < tB.interest) bankA.classList.add('winner');

    const intDelta = Math.abs(tA.interest - tB.interest);
    document.getElementById('ln-delta-headline').innerHTML =
      intDelta < 1
        ? 'Both rates produce the same total cost.'
        : `${cheaperIsB ? 'The lower rate' : 'Your current rate'} saves <strong>${fmt.format(intDelta)}</strong> over the loan.`;
    document.getElementById('ln-delta-int').textContent =
      intDelta < 1 ? '$0' : (cheaperIsB ? '−' : '+') + fmt.format(intDelta);

    comparePanel.hidden = false;
    comparePill.hidden = false;
  } else {
    comparePanel.hidden = true;
    comparePill.hidden = true;
  }

  // --- Verifier + disclaimer ---
  if (!isNew) calcVerifier();
  const flags = [];
  if (offset > 0)        flags.push('constant offset');
  if (ioMonths > 0)      flags.push(`${(ioMonths / 12).toFixed(1).replace('.0', '')}yr IO period`);
  if (lnRates.length > 0) flags.push(`${lnRates.length} rate change${lnRates.length > 1 ? 's' : ''}`);
  if (lnExtras.length > 0 || monthlyExtra > 0) {
    const n = lnExtras.length + (monthlyExtra > 0 ? 1 : 0);
    flags.push(`${n} extra repayment stream${n > 1 ? 's' : ''}`);
  }
  document.getElementById('ln-disclaimer').textContent =
    'Simulation models: ' + (flags.length ? flags.join(' · ') : 'constant rate, no extras, no offset') + '.';

  updateMiniBar();
}

/* ---------- Interest-charge verifier (existing loans) ---------- */
function calcVerifier() {
  const balance = num('ln-amount');
  const rate    = (+document.getElementById('ln-rate').value || 0) / 100;
  const charge  = num('ln-charge');
  const days    = +document.getElementById('ln-days').value || 30;
  if (balance <= 0 || charge <= 0 || rate <= 0) return;
  const dailyRate = rate / 365;
  const effective = charge / (dailyRate * days);
  const impliedOffset = Math.max(balance - effective, 0);
  document.getElementById('ln-implied-offset').textContent = fmt.format(Math.round(impliedOffset));
}

/* ---------- Chart (hand-rolled SVG) ---------- */
function chartAxisMax(v) {
  const step = v >= 2000000 ? 500000 : v >= 500000 ? 100000 : v >= 100000 ? 20000 : 5000;
  return Math.ceil(v / step) * step;
}
function chartMoney(v) {
  if (v >= 1000000) {
    const m = v / 1000000;
    const text = Math.abs(m - Math.round(m)) < 0.05
      ? String(Math.round(m))
      : String(Math.round(m * 10) / 10);
    return '$' + text + 'm';
  }
  if (v >= 1000) return '$' + Math.round(v / 1000) + 'k';
  return '$' + Math.round(v);
}
function renderChart(sim, amount) {
  const svg = document.getElementById('ln-chart');
  const W = 600, H = 260, padL = 46, padR = 18, padT = 12, padB = 30;
  const innerW = W - padL - padR, innerH = H - padT - padB;
  const rows = sim.rows;
  if (rows.length === 0) { svg.innerHTML = ''; return; }

  let cumP = 0, cumI = 0;
  const points = rows.map((row, i) => {
    cumP += row.principal;
    cumI += row.interest;
    return { x: i, bal: row.balance, cumI, cumP };
  });
  points.unshift({ x: -1, bal: amount, cumI: 0, cumP: 0 });

  // Cumulative interest often exceeds the loan amount. Scale to the
  // highest point on any series instead of clipping at the loan balance.
  const peak = points.reduce((m, p) => Math.max(m, p.bal, p.cumI, p.cumP), 0);
  const maxBal = chartAxisMax(Math.max(peak, amount, 1));

  const xMax = rows.length;
  const xScale = x => padL + ((x + 1) / xMax) * innerW;
  const yScale = v => padT + (1 - v / maxBal) * innerH;

  const buildPath = key =>
    points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.x).toFixed(1)} ${yScale(p[key]).toFixed(1)}`).join(' ');

  const balArea =
    `M ${xScale(-1)} ${yScale(0)} ` +
    points.map(p => `L ${xScale(p.x).toFixed(1)} ${yScale(p.bal).toFixed(1)}`).join(' ') +
    ` L ${xScale(xMax - 1)} ${yScale(0)} Z`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(t => {
    const v = maxBal * t;
    const y = yScale(v);
    const label = chartMoney(v);
    return `<line class="gridline" x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}"/>` +
           `<text class="axis-label" x="${padL - 6}" y="${y + 3}" text-anchor="end">${label}</text>`;
  }).join('');

  const years = Math.ceil(rows.length / 12);
  const tickEvery = years <= 10 ? 1 : years <= 20 ? 2 : 5;
  let xTicks = '';
  for (let y = 0; y <= years; y += tickEvery) {
    const xPos = xScale(y * 12 - 1);
    xTicks += `<line class="axis-tick" x1="${xPos}" x2="${xPos}" y1="${H - padB}" y2="${H - padB + 4}"/>` +
              `<text class="axis-label" x="${xPos}" y="${H - padB + 16}" text-anchor="middle">${y}y</text>`;
  }

  svg.innerHTML =
    yTicks +
    xTicks +
    `<line class="axis" x1="${padL}" x2="${W - padR}" y1="${H - padB}" y2="${H - padB}"/>` +
    `<line class="axis" x1="${padL}" x2="${padL}" y1="${padT}" y2="${H - padB}"/>` +
    `<path class="area area-balance" d="${balArea}"/>` +
    `<path class="line line-principal" d="${buildPath('cumP')}"/>` +
    `<path class="line line-interest"  d="${buildPath('cumI')}"/>` +
    `<path class="line line-balance"   d="${buildPath('bal')}"/>`;
}

/* ---------- Schedule table ---------- */
function renderSchedule(sim) {
  const tbody = document.getElementById('ln-schedule-body');
  const rows = sim.rows;
  if (rows.length === 0) { tbody.innerHTML = ''; return; }

  let html = '';
  if (lnView === 'monthly') {
    const cap = Math.min(rows.length, 600);
    for (let i = 0; i < cap; i++) {
      const r = rows[i];
      html += `<tr>` +
        `<td>${i + 1}</td>` +
        `<td class="num">${fmt2.format(r.payment)}</td>` +
        `<td class="num">${fmt2.format(r.interest)}</td>` +
        `<td class="num">${fmt2.format(r.principal)}</td>` +
        `<td class="num">${fmt.format(r.balance)}</td>` +
        `</tr>`;
    }
  } else {
    let year = 0;
    while (year * 12 < rows.length) {
      const slice = rows.slice(year * 12, (year + 1) * 12);
      const pay = slice.reduce((s, r) => s + r.payment, 0);
      const intr = slice.reduce((s, r) => s + r.interest, 0);
      const prin = slice.reduce((s, r) => s + r.principal, 0);
      const endBal = slice[slice.length - 1].balance;
      year++;
      html += `<tr class="year-row">` +
        `<td>Year ${year}</td>` +
        `<td class="num">${fmt.format(pay)}</td>` +
        `<td class="num">${fmt.format(intr)}</td>` +
        `<td class="num">${fmt.format(prin)}</td>` +
        `<td class="num">${fmt.format(endBal)}</td>` +
        `</tr>`;
    }
  }
  tbody.innerHTML = html;
}

['ln-amount', 'ln-rate', 'ln-rate2', 'ln-term', 'ln-term-months', 'ln-payment', 'ln-extra',
 'ln-offset', 'ln-io-years', 'ln-io-months', 'ln-start', 'ln-prop-value']
  .forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', calcLoan);
  });
document.getElementById('ln-offset-end').addEventListener('change', calcLoan);
document.getElementById('ln-compare-section').addEventListener('toggle', calcLoan);
document.getElementById('sd-cost-section').addEventListener('toggle', () => SHARE.updateHash());
['ln-charge', 'ln-days'].forEach(id =>
  document.getElementById(id).addEventListener('input', calcVerifier));

/* ============================================================
   STAMP DUTY (Australian states and territories)
   Residential transfer duty. Foreign-purchaser surcharges,
   off-the-plan concessions and pensioner reductions are not included.
   Each scale is cited beside its table. Figures are rounded to the
   nearest dollar when displayed.
   ============================================================ */

// "for every $100 or part of $100". Round to the cent first so an exact
// hundred is not bumped up by floating-point error.
function partsOf100(excess) {
  if (excess <= 0) return 0;
  return Math.ceil(Math.round(excess * 100) / 10000);
}

// NSW general transfer duty and residential premium duty, 2026/27
// (contract date 1 July 2026 – 30 June 2027). Owner-occupier and investor
// residential purchases use this same scale. Worked examples on the Revenue
// NSW page use a continuous rate, not a round-up to the next $100.
// https://www.revenue.nsw.gov.au/taxes-duties-levies-royalties/transfer-duty/understanding-transfer-duty/calculate-transfer-duty
// (updated 6 October 2026). Premium threshold $3,870,000:
// https://www.revenue.nsw.gov.au/property-professionals-resource-centre/guides-rulings-cpns/topics/contracts-for-sale-of-land-and-transfers/premium-property-duty
// (updated 12 November 2026).
function nswDuty(p) {
  if (p <= 18000) return Math.max(20, p * 0.0125);
  if (p <= 38000) return 225 + (p - 18000) * 0.015;
  if (p <= 103000) return 525 + (p - 38000) * 0.0175;
  if (p <= 387000) return 1662 + (p - 103000) * 0.035;
  if (p <= 1290000) return 11602 + (p - 387000) * 0.045;
  if (p <= 3870000) return 52237 + (p - 1290000) * 0.055;
  return 194137 + (p - 3870000) * 0.07;
}

// First Home Buyers Assistance Scheme for a home: no duty at or under
// $800,000; a concession below $1,000,000. Duties Act 1997 (NSW) s 78A:
// duty = N − (1,000,000 − V) / 200,000 × D, where D is ordinary duty at $800,000.
// https://www.nsw.gov.au/housing-and-construction/buying-and-selling-property/home-buying-assistance/first-home-buyers-assistance-scheme
function nswFhb(p) {
  if (p <= 800000) return 0;
  if (p >= 1000000) return nswDuty(p);
  const normal = nswDuty(p);
  const atCap = nswDuty(800000);
  return normal - ((1000000 - p) / 200000) * atCap;
}

// Victoria general (non-principal place of residence) rates, contracts on or
// after 1 July 2021. An investment property or holiday home uses this scale
// at every price.
// https://www.sro.vic.gov.au/about-us/rates-and-statistics/current-rates/land-transfer-duty-non-principal-place-residence-current-rates
// (updated 29 September 2026).
function vicGeneral(p) {
  if (p <= 25000) return p * 0.014;
  if (p <= 130000) return 350 + (p - 25000) * 0.024;
  if (p <= 960000) return 2870 + (p - 130000) * 0.06;
  if (p <= 2000000) return p * 0.055;
  return 110000 + (p - 2000000) * 0.065;
}

// Victoria principal place of residence rates, contracts on or after 6 May 2008.
// The concession applies up to $550,000. Above that, the general rate applies,
// so owner-occupier and investor duty are the same over $550,000.
// https://www.sro.vic.gov.au/about-us/rates-and-statistics/current-rates/land-transfer-duty-principal-place-residence-current-rates
// (updated 29 September 2026).
function vicPpr(p) {
  if (p > 550000) return vicGeneral(p);
  if (p <= 25000) return p * 0.014;
  if (p <= 130000) return 350 + (p - 25000) * 0.024;
  if (p <= 440000) return 2870 + (p - 130000) * 0.05;
  return 18370 + (p - 440000) * 0.06;
}

// First home buyer exemption or concession. No duty at or under $600,000.
// From $600,000 to $750,000: duty otherwise payable × (value − 600,000) / 150,000
// (Duties Act 2000 (Vic) s 57JA). Above $550,000 that starting duty is the general rate.
// https://www.sro.vic.gov.au/buying-property/land-transfer-stamp-duty/concessions-exemptions-and-waivers/first-home-buyers/first-home-buyer-duty-exemption-or-concession
// (updated 20 November 2026).
function vicFhb(p) {
  if (p <= 600000) return 0;
  if (p <= 750000) return vicGeneral(p) * ((p - 600000) / 150000);
  return vicGeneral(p);
}

// Queensland general transfer duty (investment property, and anything that
// is not an eligible home). "Per $100 or part of $100".
// https://qro.qld.gov.au/duties/transfer-duty/calculate/rates/
function qldGeneral(p) {
  if (p <= 5000) return 0;
  if (p <= 75000) return partsOf100(p - 5000) * 1.5;
  if (p <= 540000) return 1050 + partsOf100(p - 75000) * 3.5;
  if (p <= 1000000) return 17325 + partsOf100(p - 540000) * 4.5;
  return 38025 + partsOf100(p - 1000000) * 5.75;
}

// Queensland home concession (owner-occupier). The $1 per $100 rate applies
// to the first $350,000; general marginal rates apply above that.
// Thresholds for contracts on or after 9 June 2024. From 1 August 2026 an
// eligible buyer must be an Australian citizen, permanent resident or
// specified foreign retiree — that test is not modelled here.
// https://qro.qld.gov.au/duties/transfer-duty/calculate/concession-rates/
// https://qro.qld.gov.au/duties/transfer-duty/concessions/homes/home-concession/
function qldHome(p) {
  if (p <= 350000) return partsOf100(p) * 1;
  if (p <= 540000) return 3500 + partsOf100(p - 350000) * 3.5;
  if (p <= 1000000) return 10150 + partsOf100(p - 540000) * 4.5;
  return 30850 + partsOf100(p - 1000000) * 5.75;
}

// Queensland first home concession: home-concession duty, minus a further
// amount that phases out in $10,000 bands. No duty at $700,000 or under.
// At $800,000 or more only the home concession remains.
// https://qro.qld.gov.au/duties/transfer-duty/concessions/homes/first-home/
function qldFhb(p) {
  if (p <= 700000) return 0;
  if (p >= 800000) return qldHome(p);
  const bands = [
    [710000, 17350], [720000, 15615], [730000, 13880], [740000, 12145],
    [750000, 10410], [760000, 8675], [770000, 6940], [780000, 5205],
    [790000, 3470], [800000, 1735]
  ];
  let deduction = 0;
  for (const [upTo, amount] of bands) {
    if (p < upTo) { deduction = amount; break; }
  }
  return Math.max(0, qldHome(p) - deduction);
}

// Western Australia general rate.
// https://www.wa.gov.au/organisation/department-of-treasury-and-finance/transfer-duty-assessment
// (updated 30 July 2026).
function waGeneral(p) {
  if (p <= 120000) return partsOf100(p) * 1.9;
  if (p <= 150000) return 2280 + partsOf100(p - 120000) * 2.85;
  if (p <= 360000) return 3135 + partsOf100(p - 150000) * 3.8;
  if (p <= 725000) return 11115 + partsOf100(p - 360000) * 4.75;
  return 28453 + partsOf100(p - 725000) * 5.15;
}

// Western Australia concessional rate for a principal place of residence
// (or a WA business asset) when the whole property is not over $200,000.
// Above $200,000 the general rate applies, so a typical home is the same
// for an owner-occupier and an investor.
function waResidential(p) {
  if (p > 200000) return waGeneral(p);
  if (p <= 120000) return partsOf100(p) * 1.5;
  return 1800 + partsOf100(p - 120000) * 4.04;
}

// Western Australia first home owner rate for a home, transactions entered
// into on or after 7 May 2026. No duty up to $600,000. From $600,001 to
// $800,000, $16.15 per $100 or part thereof above $600,000. General rate
// above $800,000.
// https://www.wa.gov.au/government/publications/duties-fact-sheet-first-home-owner-rate
// (updated 27 August 2026).
// https://www.wa.gov.au/government/announcements/2026-27-housing-taxation-package
function waFhb(p) {
  if (p <= 600000) return 0;
  if (p <= 800000) return partsOf100(p - 600000) * 16.15;
  return waGeneral(p);
}

// South Australia general conveyance duty. The same scale applies to
// owner-occupiers and investors. "Per $100 or part of $100".
// https://revenuesa.sa.gov.au/stamp-duty/rate-of-stamp-duty
function saDuty(p) {
  if (p <= 12000) return partsOf100(p) * 1;
  if (p <= 30000) return 120 + partsOf100(p - 12000) * 2;
  if (p <= 50000) return 480 + partsOf100(p - 30000) * 3;
  if (p <= 100000) return 1080 + partsOf100(p - 50000) * 3.5;
  if (p <= 200000) return 2830 + partsOf100(p - 100000) * 4;
  if (p <= 250000) return 6830 + partsOf100(p - 200000) * 4.25;
  if (p <= 300000) return 8955 + partsOf100(p - 250000) * 4.75;
  if (p <= 500000) return 11330 + partsOf100(p - 300000) * 5;
  return 21330 + partsOf100(p - 500000) * 5.5;
}

// Tasmania general duty, in force since 21 October 2013 and still current.
// Owner-occupier and investor use the same scale.
// https://www.sro.tas.gov.au/property-transfer-duties/rates-of-duty
// The 100% first-home exemption for established homes is not available for
// settlements after 30 June 2026, so a first home buyer pays this rate too.
// https://www.sro.tas.gov.au/property-transfer-duties/concessions-exemptions/first-home-buyers-of-established-homes-duty-relief
function tasDuty(p) {
  if (p <= 3000) return 50;
  if (p <= 25000) return 50 + partsOf100(p - 3000) * 1.75;
  if (p <= 75000) return 435 + partsOf100(p - 25000) * 2.25;
  if (p <= 200000) return 1560 + partsOf100(p - 75000) * 3.5;
  if (p <= 375000) return 5935 + partsOf100(p - 200000) * 4;
  if (p <= 725000) return 12935 + partsOf100(p - 375000) * 4.25;
  return 27810 + partsOf100(p - 725000) * 4.5;
}

// ACT non-commercial conveyance duty from 1 July 2026. Table 1 is an
// eligible owner-occupier; table 2 is not. They differ below $1,455,000
// and both use 4.54% of the whole value above that.
// https://www.revenue.act.gov.au/rates-and-property-charges/conveyance-duty-stamp-duty/conveyance-duty-for-non-commercial-property
// Taxation Administration (Amounts Payable—Duty) Determination 2026,
// commencing 1 July 2026.
function actOwner(p) {
  if (p <= 260000) return partsOf100(p) * 0.28;
  if (p <= 300000) return 728 + partsOf100(p - 260000) * 2.2;
  if (p <= 500000) return 1608 + partsOf100(p - 300000) * 3.4;
  if (p <= 750000) return 8408 + partsOf100(p - 500000) * 4.32;
  if (p <= 1000000) return 19208 + partsOf100(p - 750000) * 5.9;
  if (p <= 1455000) return 33958 + partsOf100(p - 1000000) * 6.4;
  return p * 0.0454;
}
function actInvestor(p) {
  if (p <= 200000) return partsOf100(p) * 1.2;
  if (p <= 300000) return 2400 + partsOf100(p - 200000) * 2.2;
  if (p <= 500000) return 4600 + partsOf100(p - 300000) * 3.4;
  if (p <= 750000) return 11400 + partsOf100(p - 500000) * 4.32;
  if (p <= 1000000) return 22200 + partsOf100(p - 750000) * 5.9;
  if (p <= 1455000) return 36950 + partsOf100(p - 1000000) * 6.4;
  return p * 0.0454;
}

// Northern Territory conveyance duty. The quadratic formula applies up to
// $525,000 and has been unchanged since 1 July 2017. The same amount is
// payable by an owner-occupier, an investor and a first home buyer.
// There is no general first-home duty concession. A separate house-and-land
// package exemption (contracts to 30 June 2027) is not applied here.
// https://treasury.nt.gov.au/dtf/territory-revenue-office/stamp-duty/frequently-asked-questions-stamp-duty
// https://nt.gov.au/property/home-owner-assistance/stamp-duty-exemption
function ntDuty(p) {
  if (p <= 525000) {
    const v = p / 1000;
    return (0.06571441 * v * v) + 15 * v;
  }
  if (p < 3000000) return p * 0.0495;
  if (p < 5000000) return p * 0.0575;
  return p * 0.0595;
}

const DUTY_NOTE = 'Estimate only. Verify with your state revenue office.';

// Foreign-purchaser duty surcharge rates, checked December 2026.
// NSW 9% from 1 Jan 2025: https://www.revenue.nsw.gov.au/taxes-duties-levies-royalties/transfer-duty/surcharge-purchaser-duty/what-is-surcharge-purchaser-duty
// VIC 8%: https://www.sro.vic.gov.au/about-us/rates-and-statistics/current-rates/foreign-purchaser-additional-duty-current-rates
// QLD 8% from 1 Jul 2024: https://qro.qld.gov.au/duties/investors/afad/
// WA 7%: https://www.wa.gov.au/government/publications/foreign-transfer-duty
// SA 7%: https://www.revenuesa.sa.gov.au/stamp-duty-land/FOS
// TAS 8% residential: https://www.sro.tas.gov.au/property-transfer-duties/foreign-investor-duty-surcharge/rates-of-surcharge
// ACT: no conveyance-duty surcharge; land tax surcharge is separate.
// NT Stamp Duty Act 1978 has no foreign-purchaser surcharge.
const FOREIGN_SURCHARGE = {
  NSW: 0.09, VIC: 0.08, QLD: 0.08, WA: 0.07, SA: 0.07, TAS: 0.08, ACT: 0, NT: 0
};

function applyForeignSurcharge(state, price, result, foreign) {
  if (!foreign) return result;
  const rate = FOREIGN_SURCHARGE[state] || 0;
  if (rate <= 0) {
    const none = state === 'ACT'
      ? 'The ACT has no foreign-purchaser surcharge on conveyance duty. A separate annual land-tax surcharge can still apply to foreign owners.'
      : 'The Northern Territory has no foreign-purchaser surcharge on stamp duty.';
    return { duty: result.duty, note: result.note + ' ' + none };
  }
  // Victoria: if the transfer is exempt from land transfer duty, it is also
  // exempt from foreign purchaser additional duty.
  if (state === 'VIC' && result.duty <= 0) {
    return { duty: 0, note: result.note + ' Victorian foreign purchaser additional duty does not apply when the transfer is exempt from land transfer duty.' };
  }
  const surcharge = price * rate;
  return {
    duty: result.duty + surcharge,
    note: result.note + ` Foreign purchaser surcharge ${(rate * 100).toFixed(0)}% adds ${fmt.format(Math.round(surcharge))}.`
  };
}

function dutyFor(state, price, buyer, saProp) {
  switch (state) {
    case 'NSW': {
      if (buyer === 'fhb') {
        return {
          duty: nswFhb(price),
          note: price <= 800000
            ? 'First Home Buyers Assistance Scheme (2026/27): no duty on a home valued at $800,000 or under.'
            : price < 1000000
              ? 'First Home Buyers Assistance Scheme (2026/27): reduced duty between $800,000 and $1 million.'
              : 'First Home Buyers Assistance Scheme (2026/27) does not apply at $1 million or more. General duty is shown.'
        };
      }
      return { duty: nswDuty(price), note: 'NSW general residential duty for 2026/27. Owner-occupiers and investors pay the same scale. ' + DUTY_NOTE };
    }
    case 'VIC': {
      if (buyer === 'fhb') {
        return {
          duty: vicFhb(price),
          note: price <= 600000
            ? 'Victorian first home buyer exemption: no duty on a home valued at $600,000 or under.'
            : price <= 750000
              ? 'Victorian first home buyer concession: duty phases in between $600,000 and $750,000.'
              : 'The Victorian first home buyer concession stops at $750,000. General duty is shown.'
        };
      }
      if (buyer === 'oo') {
        return {
          duty: vicPpr(price),
          note: price <= 550000
            ? 'Victorian principal place of residence rate, which is lower than the general rate up to $550,000.'
            : 'Above $550,000 the principal place of residence concession does not apply, so this is the general rate.'
        };
      }
      return { duty: vicGeneral(price), note: 'Victorian general rate (investment or holiday home). A home you will live in uses a lower rate up to $550,000.' };
    }
    case 'QLD': {
      if (buyer === 'fhb') {
        return {
          duty: qldFhb(price),
          note: price <= 700000
            ? 'Queensland first home concession: no duty on a home valued at $700,000 or under.'
            : price < 800000
              ? 'Queensland first home concession: home-concession duty minus a further amount that phases out by $800,000.'
              : 'The Queensland first home concession ends at $800,000. The owner-occupier home concession still applies.'
        };
      }
      if (buyer === 'oo') {
        return { duty: qldHome(price), note: 'Queensland home concession for an owner-occupier. An investment property pays the higher general rate.' };
      }
      return { duty: qldGeneral(price), note: 'Queensland general transfer duty for an investment property. A home you will live in uses the home concession.' };
    }
    case 'WA': {
      if (buyer === 'fhb') {
        return {
          duty: waFhb(price),
          note: price <= 600000
            ? 'Western Australian first home owner rate (from 7 May 2026): no duty on a home valued at $600,000 or under.'
            : price <= 800000
              ? 'Western Australian first home owner rate (from 7 May 2026): $16.15 per $100 above $600,000, up to $800,000.'
              : 'The Western Australian first home owner rate stops above $800,000. General duty is shown.'
        };
      }
      if (buyer === 'oo') {
        return {
          duty: waResidential(price),
          note: price <= 200000
            ? 'Western Australian concessional rate for a principal place of residence valued at $200,000 or under.'
            : 'Above $200,000 an owner-occupier pays the same general rate as an investor.'
        };
      }
      return { duty: waGeneral(price), note: 'Western Australian general rate. ' + DUTY_NOTE };
    }
    case 'SA': {
      const general = saDuty(price);
      if (buyer === 'fhb') {
        const kind = saProp || 'established';
        const eligible = kind === 'new' || kind === 'offplan' || kind === 'vacant';
        if (eligible) {
          const label = kind === 'new' ? 'new home' : kind === 'offplan' ? 'off-the-plan apartment' : 'vacant land';
          return {
            duty: 0,
            note: `First home buyer relief (contracts from 13 February 2025): no duty on an eligible ${label}, at any price. Confirm eligibility with RevenueSA.`
          };
        }
        return {
          duty: general,
          note: `An established home does not qualify for South Australian first home buyer stamp duty relief. This is the general rate of ${fmt.format(Math.round(general))}. Relief applies only to a new home, off-the-plan apartment, or vacant land.`
        };
      }
      return { duty: general, note: 'South Australian general conveyance duty. Owner-occupiers and investors pay the same scale. ' + DUTY_NOTE };
    }
    case 'TAS': {
      const duty = tasDuty(price);
      if (buyer === 'fhb') {
        return { duty, note: 'Tasmania has no first-home duty concession for settlements after 30 June 2026. This is the general rate, the same as for any other buyer.' };
      }
      return { duty, note: 'Tasmanian general duty (rates since 21 October 2013). Owner-occupiers and investors pay the same scale.' };
    }
    case 'ACT': {
      if (buyer === 'fhb') {
        return { duty: 0, note: 'ACT Home Buyer Concession Scheme (from 1 July 2026): no duty, with no price cap, if no buyer or their domestic partner has owned property in the last five years.' };
      }
      if (buyer === 'oo') {
        return { duty: actOwner(price), note: 'ACT owner-occupier conveyance duty from 1 July 2026. A purchase that is not owner-occupied uses a higher scale below $1,455,000.' };
      }
      return { duty: actInvestor(price), note: 'ACT non-owner-occupier conveyance duty from 1 July 2026.' };
    }
    case 'NT': {
      const duty = ntDuty(price);
      if (buyer === 'fhb') {
        return { duty, note: 'The Northern Territory has no general first-home duty concession, so this is the same duty as any other buyer. The house-and-land package exemption is narrower and is not applied here.' };
      }
      return { duty, note: 'Northern Territory conveyance duty (formula since 1 July 2017). Owner-occupiers and investors pay the same amount.' };
    }
    default:
      return { duty: 0, note: DUTY_NOTE };
  }
}

let sdBuyer = 'oo';
let sdSaProp = 'established';

function saFhbPropertyApplies() {
  return document.getElementById('sd-state').value === 'SA' && sdBuyer === 'fhb';
}

function updateSaPropUI() {
  const card = document.getElementById('sd-sa-prop-card');
  if (!card) return;
  const show = saFhbPropertyApplies();
  card.hidden = !show;
  if (show && !PHONE_LAYOUT.matches) card.open = true;
}

document.querySelectorAll('#stamp .seg').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#stamp .seg').forEach(b => b.classList.toggle('active', b === btn));
    sdBuyer = btn.dataset.buyer;
    calcStampDuty();
  });
});

function calcStampDuty() {
  const price = num('sd-price');
  const state = document.getElementById('sd-state').value;
  const propEl = document.getElementById('sd-sa-prop');
  if (propEl) sdSaProp = propEl.value || 'established';
  updateSaPropUI();
  if (price <= 0) return;

  const foreign = document.getElementById('sd-foreign') && document.getElementById('sd-foreign').checked;
  const result = applyForeignSurcharge(state, price, dutyFor(state, price, sdBuyer, sdSaProp), foreign);
  document.getElementById('sd-amount').textContent = fmt.format(Math.round(result.duty));
  document.getElementById('sd-rate').textContent = pct(result.duty / price);
  document.getElementById('sd-note').textContent = result.note;
  calcCostToBuy(result.duty);
  updateMiniBar();
}
['sd-price', 'sd-state', 'sd-sa-prop'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', calcStampDuty);
});
document.getElementById('sd-sa-prop').addEventListener('change', calcStampDuty);
document.getElementById('sd-state').addEventListener('change', calcStampDuty);
document.getElementById('sd-foreign').addEventListener('change', calcStampDuty);

/* ============================================================
   BORROWING POWER
   ============================================================ */
let bpHousehold = 'single';
document.querySelectorAll('#borrow [data-household]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#borrow [data-household]').forEach(b => b.classList.toggle('active', b === btn));
    bpHousehold = btn.dataset.household;
    calcBorrowing();
  });
});

function updateCoupleIncomeUI() {
  const couple = bpHousehold === 'couple';
  const card = document.getElementById('bp-income2-card');
  if (card) {
    card.hidden = !couple;
    if (couple && !PHONE_LAYOUT.matches) card.open = true;
  }
  const label = document.getElementById('bp-income-label');
  if (label) label.textContent = couple ? 'Your annual gross income' : 'Annual gross income';
  const cardLabel = document.querySelector('#bp-income-card .input-card-label');
  if (cardLabel) cardLabel.textContent = couple ? 'Your income' : 'Annual income';
  const help2 = document.getElementById('bp-help2-row');
  if (help2) help2.hidden = !couple;
}

function calcBorrowing() {
  updateCoupleIncomeUI();
  const income   = num('bp-income');
  const income2  = bpHousehold === 'couple' ? num('bp-income2') : 0;
  const expenses = num('bp-expenses');
  const debts    = num('bp-debts');
  const cards    = num('bp-cards');
  const deps     = +document.getElementById('bp-deps').value || 0;
  const rate     = (+document.getElementById('bp-rate').value || 0) / 100;
  const termY    = +document.getElementById('bp-term').value || 0;
  const termM    = +document.getElementById('bp-term-months').value || 0;
  const term     = Math.max(1 / 12, termY + termM / 12);
  const combined = income + income2;

  if (combined <= 0) return;

  let netAnnual;
  if (bpHousehold === 'couple') {
    const levy = coupleMedicareLevy(income, income2, deps);
    netAnnual = (afterTax(income) - levy.levy1) + (afterTax(income2) - levy.levy2);
  } else {
    netAnnual = afterTax(income) - medicareLevy(income, bpHousehold, deps);
  }
  if (document.getElementById('bp-help') && document.getElementById('bp-help').checked) {
    netAnnual -= helpRepayment(income);
  }
  if (bpHousehold === 'couple' && document.getElementById('bp-help2') && document.getElementById('bp-help2').checked) {
    netAnnual -= helpRepayment(income2);
  }
  const netMonthly = netAnnual / 12;

  // Lenders floor declared expenses at the HEM benchmark
  const hem = hemMonthly(combined, bpHousehold, deps);
  const living = Math.max(expenses, hem);
  const note = document.getElementById('bp-hem-note');
  if (hem > expenses) {
    note.hidden = false;
    note.innerHTML = `Assessed using the <strong>HEM benchmark of ${fmt.format(Math.round(hem))}/month</strong> ` +
      `instead of your declared ${fmt.format(expenses)} — lenders ignore declared expenses below HEM.`;
  } else {
    note.hidden = true;
  }

  // Credit cards: lenders assess the limit, not the balance drawn.
  // APG 223 gives 3% of the committed limit per month as an example of a
  // prudent repayment. Many lenders use 3.8% (45.6% a year). This estimate
  // uses 3.8%.
  const cardCommitment = cards * 0.038;
  const surplus = netMonthly - living - debts - cardCommitment;
  const maxPayment = Math.max(surplus * 0.85, 0);

  const r = rate / 12;
  const n = term * 12;
  const maxLoan = r === 0
    ? maxPayment * n
    : (maxPayment * (1 - Math.pow(1 + r, -n))) / r;

  document.getElementById('bp-amount').textContent = fmt.format(Math.round(maxLoan));
  document.getElementById('bp-payment').textContent = fmt2.format(maxPayment);
  updateMiniBar();
}

function afterTax(gross) {
  // 2026–27 resident rates, excluding the Medicare levy. The rate on
  // $18,201–$45,000 is 15% from 1 July 2026 (it was 16% in 2024–25 and 2025–26).
  // https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents
  // (updated 13 August 2026).
  let tax = 0;
  if (gross > 190000)      tax = 51370 + (gross - 190000) * 0.45;
  else if (gross > 135000) tax = 31020 + (gross - 135000) * 0.37;
  else if (gross > 45000)  tax = 4020  + (gross - 45000)  * 0.30;
  else if (gross > 18200)  tax = (gross - 18200) * 0.15;
  return gross - tax;
}

function coupleMedicareLevy(income1, income2, deps) {
  // Each spouse pays the levy on their own taxable income. The low-income
  // reduction uses family taxable income:
  // https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy/medicare-levy-reduction/medicare-levy-reduction-family-income
  const familyIncome = income1 + income2;
  const threshold = 47238 + 4338 * deps;
  if (familyIncome <= threshold) return { levy1: 0, levy2: 0 };
  const familyLevy = Math.min(0.02 * familyIncome, 0.10 * (familyIncome - threshold));
  if (familyIncome <= 0) return { levy1: 0, levy2: 0 };
  // Above the family shade-in, this equals 2% of each person's income.
  return {
    levy1: familyLevy * (income1 / familyIncome),
    levy2: familyLevy * (income2 / familyIncome)
  };
}

function helpRepayment(income) {
  // 2026–27 compulsory repayment, marginal rates from 2025–26.
  // https://www.ato.gov.au/tax-rates-and-codes/study-and-training-loan-minimum-repayment-income-and-rates
  // (updated 30 June 2026). Minimum repayment income $69,528.
  if (income <= 69528) return 0;
  if (income <= 129717) return (income - 69528) * 0.15;
  if (income <= 186050) return 9028 + (income - 129717) * 0.17;
  return income * 0.10;
}

function medicareLevy(gross, household, deps) {
  // 2% levy. Between the lower and upper thresholds the levy is 10% of the
  // amount over the lower threshold, until that equals 2% of income.
  // Thresholds used by the ATO withholding schedules from 1 July 2026
  // (Taxation Administration (Withholding Schedules) Instrument 2026 and
  // NAT 1004): single $28,011; family $47,238 + $4,338 per dependant.
  // The ATO reduction pages publish the same amounts and still label the
  // year 2025–26 (updated 30 June 2026):
  // https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy/medicare-levy-reduction/medicare-levy-reduction-for-low-income-earners
  // https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy/medicare-levy-reduction/medicare-levy-reduction-family-income
  // A sole parent uses the family threshold, so dependants count for a single too.
  const family = household === 'couple' || deps > 0;
  const threshold = family ? 47238 + 4338 * deps : 28011;
  if (gross <= threshold) return 0;
  return Math.min(0.02 * gross, 0.10 * (gross - threshold));
}

function hemMonthly(grossAnnual, household, deps) {
  // Simplified HEM: base by household, + per-dependant, scaling gently with income.
  const base = household === 'couple' ? 3100 : 1750;
  const depCost = 550 * deps;
  const uplift = Math.min(1500, Math.max(0, (grossAnnual - 80000) / 12 * 0.025));
  return base + depCost + uplift;
}

['bp-income', 'bp-income2', 'bp-expenses', 'bp-debts', 'bp-cards', 'bp-deps', 'bp-rate', 'bp-term', 'bp-term-months']
  .forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', calcBorrowing);
  });
['bp-help', 'bp-help2'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', calcBorrowing);
});

/* ============================================================
   LMI ESTIMATOR
   ============================================================ */
const LMI_GRID = {
  '81-85': { tiers: [[300000,0.475],[500000,0.568],[600000,0.781],[750000,0.904],[1000000,0.913],[Infinity,1.296]] },
  '85-87': { tiers: [[300000,0.727],[500000,0.969],[600000,1.234],[750000,1.388],[1000000,1.443],[Infinity,1.946]] },
  '87-90': { tiers: [[300000,1.234],[500000,1.622],[600000,1.984],[750000,2.169],[1000000,2.282],[Infinity,2.580]] },
  '90-91': { tiers: [[300000,2.013],[500000,2.518],[600000,3.222],[750000,3.305],[1000000,3.466],[Infinity,3.978]] },
  '91-95': { tiers: [[300000,2.661],[500000,3.351],[600000,3.800],[750000,3.929],[1000000,4.158],[Infinity,4.736]] },
  '95-97': { tiers: [[300000,3.353],[500000,3.881],[600000,4.450],[750000,4.612],[1000000,4.825],[Infinity,5.499]] }
};

function lmiBand(lvr) {
  if (lvr <= 0.80) return null;
  if (lvr <= 0.85) return '81-85';
  if (lvr <= 0.87) return '85-87';
  if (lvr <= 0.90) return '87-90';
  if (lvr <= 0.91) return '90-91';
  if (lvr <= 0.95) return '91-95';
  return '95-97';
}

function lmiPremium(price, deposit) {
  if (price <= 0) return 0;
  const loan = Math.max(price - deposit, 0);
  const lvr = loan / price;
  const band = lmiBand(lvr);
  if (!band) return 0;
  const grid = LMI_GRID[band];
  let rate = grid.tiers[grid.tiers.length - 1][1];
  for (const [cap, r] of grid.tiers) {
    if (loan <= cap) { rate = r; break; }
  }
  return loan * (rate / 100);
}

function calcLMI() {
  const price   = num('lmi-price');
  const deposit = num('lmi-deposit');
  if (price <= 0) return;

  const loan = Math.max(price - deposit, 0);
  const lvr  = loan / price;

  document.getElementById('lmi-loan').textContent = fmt.format(loan);
  document.getElementById('lmi-lvr').textContent = pct(lvr);
  document.getElementById('lmi-amount').textContent = fmt.format(Math.round(lmiPremium(price, deposit)));
  updateMiniBar();
}

// First Home Owner Grant amounts and caps checked December 2026.
// NSW $10,000 new home ≤ $600,000: https://www.revenue.nsw.gov.au/grants-schemes/first-home-owner-new-homes-grant
// VIC $10,000 new home ≤ $750,000: https://www.sro.vic.gov.au/about-us/rates-and-statistics/current-rates/first-home-owner-grant-current-rates
// QLD $30,000 new home < $750,000: https://qro.qld.gov.au/property-concessions-grants/first-home-grant/eligibility/
// WA $10,000 new home, $800,000 south of the 26th parallel: https://www.wa.gov.au/government/publications/about-the-first-home-owner-grant
// SA up to $15,000 new home / off-the-plan, not vacant land alone: https://www.revenuesa.sa.gov.au/first-home-owners-grant
// TAS $20,000 new home, 1 July 2026 – 30 June 2027: https://www.sro.tas.gov.au/first-home-owner/eligibility
// ACT grant ceased 1 July 2019: https://www.revenue.act.gov.au/home-buyer-assistance/first-home-owner-grant
// NT HomeGrown Territory Grant $50,000 new home, contracts to 30 September 2027: https://nt.gov.au/property/home-owner-assistance/buy-build-new-home
function firstHomeGrant(state, price, isNewHome) {
  if (state === 'ACT') {
    return { amount: 0, note: 'The ACT has no First Home Owner Grant. Payments ceased on 1 July 2019 and were replaced by the Home Buyer Concession Scheme, which reduces stamp duty rather than paying a grant.' };
  }
  if (!isNewHome) {
    return { amount: 0, note: state === 'NT'
      ? 'The $50,000 HomeGrown Territory Grant is for a new home. The earlier $10,000 established-home grant applied only to contracts signed by 30 September 2025.'
      : 'This grant is for a new home, off-the-plan purchase, or substantially renovated home. An established home does not qualify.' };
  }
  if (state === 'NSW') {
    if (price > 600000) return { amount: 0, note: 'NSW First Home Owner (New Homes) Grant: $10,000, but the purchase price must not exceed $600,000 for a newly built home.' };
    return { amount: 10000, note: 'NSW First Home Owner (New Homes) Grant: $10,000 for an eligible new home priced at $600,000 or under.' };
  }
  if (state === 'VIC') {
    if (price > 750000) return { amount: 0, note: 'Victorian First Home Owner Grant: $10,000, for an eligible new home valued at up to $750,000.' };
    return { amount: 10000, note: 'Victorian First Home Owner Grant: $10,000 for an eligible new home valued at up to $750,000.' };
  }
  if (state === 'QLD') {
    if (price >= 750000) return { amount: 0, note: 'Queensland first home owner grant: $30,000, for a new home valued at less than $750,000.' };
    return { amount: 30000, note: 'Queensland first home owner grant: $30,000 for an eligible new home valued at less than $750,000.' };
  }
  if (state === 'WA') {
    if (price > 800000) return { amount: 0, note: 'WA First Home Owner Grant: $10,000. The cap is $800,000 south of the 26th parallel (including Perth) and $1,000,000 north of it. This estimate uses the $800,000 cap.' };
    return { amount: Math.min(10000, price), note: 'WA First Home Owner Grant: $10,000 for an eligible new home. Cap $800,000 south of the 26th parallel, $1,000,000 north.' };
  }
  if (state === 'SA') {
    if (sdSaProp === 'vacant') return { amount: 0, note: 'South Australian First Home Owner Grant does not apply to vacant land alone. It can apply once there is a contract to build a new home.' };
    return { amount: Math.min(15000, price), note: 'South Australian First Home Owner Grant: up to $15,000 for an eligible new home or off-the-plan apartment. No price cap for contracts from 6 June 2024.' };
  }
  if (state === 'TAS') {
    return { amount: 20000, note: 'Tasmanian First Home Owner Grant: $20,000 for an eligible new home with a transaction commencing between 1 July 2026 and 30 June 2027.' };
  }
  if (state === 'NT') {
    return { amount: 50000, note: 'Northern Territory HomeGrown Territory Grant: $50,000 for an eligible first home buyer building or buying a new home. Contracts must be signed by 30 September 2027. No price cap.' };
  }
  return { amount: 0, note: 'No First Home Owner Grant is modelled for this state.' };
}

const SCHEME_CAPITAL_CAP = {
  NSW: 1500000, VIC: 950000, QLD: 1000000, WA: 850000,
  SA: 900000, TAS: 700000, ACT: 1000000, NT: 750000
};

function schemeNote(state, price, deposit) {
  const cap = SCHEME_CAPITAL_CAP[state];
  const minDeposit = price * 0.05;
  const bits = [
    'Australian Government 5% Deposit Scheme: no Lenders Mortgage Insurance if you qualify.',
    'You generally need at least a 5% deposit, to buy a home to live in, and a price at or under the location cap.'
  ];
  if (cap) bits.push(`Capital-city cap for ${state}: ${fmt.format(cap)}. Regional caps can be lower.`);
  if (deposit + 0.5 < minDeposit) bits.push(`This deposit is under 5% (${fmt.format(Math.round(minDeposit))}).`);
  if (cap && price > cap) bits.push('This price is above the capital-city cap, so a regional cap is even less likely to fit.');
  bits.push('Confirm eligibility with a participating lender.');
  return bits.join(' ');
}

function costIsNewHome() {
  const state = document.getElementById('sd-state').value;
  if (state === 'SA' && sdBuyer === 'fhb') {
    return sdSaProp === 'new' || sdSaProp === 'offplan';
  }
  const box = document.getElementById('sd-cost-newhome');
  return !!(box && box.checked);
}

function updateFhbHelpUI() {
  const wrap = document.getElementById('sd-fhb-help');
  if (!wrap) return;
  const show = sdBuyer === 'fhb';
  wrap.hidden = !show;
  const newRow = document.getElementById('sd-newhome-row');
  if (newRow) newRow.hidden = document.getElementById('sd-state').value === 'SA';
}

function calcCostToBuy(duty) {
  const price = num('sd-price');
  const depositEl = document.getElementById('sd-cost-deposit');
  if (!depositEl) return;
  updateFhbHelpUI();
  const deposit = num('sd-cost-deposit');
  const fees = num('sd-cost-fees');
  const convey = num('sd-cost-convey');
  const state = document.getElementById('sd-state').value;
  const foreign = document.getElementById('sd-foreign') && document.getElementById('sd-foreign').checked;
  const dutyAmt = duty != null ? duty : applyForeignSurcharge(state, price, dutyFor(state, price, sdBuyer, sdSaProp), foreign).duty;
  const schemeOn = sdBuyer === 'fhb' && document.getElementById('sd-cost-scheme') && document.getElementById('sd-cost-scheme').checked;
  const fhogOn = sdBuyer === 'fhb' && document.getElementById('sd-cost-fhog') && document.getElementById('sd-cost-fhog').checked;
  let lmi = lmiPremium(price, deposit);
  if (schemeOn) lmi = 0;
  const grantInfo = firstHomeGrant(state, price, costIsNewHome());
  const grant = fhogOn ? grantInfo.amount : 0;
  const total = Math.max(0, deposit + dutyAmt + lmi + fees + convey - grant);

  const buyerLabel = sdBuyer === 'fhb' ? 'first home buyer' : sdBuyer === 'inv' ? 'investor' : 'owner-occupier';
  const carry = document.getElementById('sd-cost-carry');
  if (carry) {
    carry.textContent = `Using the ${fmt.format(price)} property price and ${buyerLabel} duty already entered above.`;
  }
  const fhogNote = document.getElementById('sd-fhog-note');
  if (fhogNote) fhogNote.textContent = sdBuyer === 'fhb' ? grantInfo.note : '';
  const schemeNoteEl = document.getElementById('sd-scheme-note');
  if (schemeNoteEl) schemeNoteEl.textContent = sdBuyer === 'fhb' ? schemeNote(state, price, deposit) : '';

  const setOut = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = fmt.format(Math.round(value));
  };
  setOut('sd-cost-deposit-out', deposit);
  setOut('sd-cost-duty-out', dutyAmt);
  setOut('sd-cost-lmi-out', lmi);
  setOut('sd-cost-fees-out', fees);
  setOut('sd-cost-convey-out', convey);
  const grantRow = document.getElementById('sd-cost-grant-row');
  if (grantRow) {
    grantRow.hidden = !(sdBuyer === 'fhb' && fhogOn);
    const grantOut = document.getElementById('sd-cost-grant-out');
    if (grantOut) grantOut.textContent = grant ? '−' + fmt.format(Math.round(grant)) : fmt.format(0);
  }
  setOut('sd-cost-total', total);
  setCardValue('sd-cost-card-value', fmt.format(Math.round(total)));
}
['lmi-price', 'lmi-deposit'].forEach(id => document.getElementById(id).addEventListener('input', calcLMI));
['sd-cost-deposit', 'sd-cost-fees', 'sd-cost-convey'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', () => calcCostToBuy());
});
['sd-cost-newhome', 'sd-cost-fhog', 'sd-cost-scheme'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('change', () => calcCostToBuy());
});

/* ============================================================
   UI HELPERS — money formatting, sliders, steppers, CTA chips,
   hero count-up, mobile mini-bar
   ============================================================ */
function parseMoney(v) { return +String(v).replace(/[^0-9.]/g, '') || 0; }
function num(id) { return parseMoney(document.getElementById(id).value); }

function formatMoneyEl(el, force) {
  const raw = el.value;
  // While typing, let cents-in-progress through untouched ("2800." / "2800.8");
  // force=true (defaults, hydration) formats everything.
  if (raw === '' || (!force && (/\.\d?$/.test(raw) || raw.endsWith('.')))) return;
  const n = parseMoney(raw);
  const hasCents = /\.\d/.test(raw);
  el.value = n ? n.toLocaleString('en-AU', hasCents ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : {}) : '';
}
function formatAllMoney() {
  document.querySelectorAll('input.money').forEach(el => formatMoneyEl(el, true));
}
document.querySelectorAll('input.money').forEach(el => {
  el.addEventListener('input', () => {
    const fromEnd = el.value.length - (el.selectionStart ?? el.value.length);
    formatMoneyEl(el);
    const pos = Math.max(0, el.value.length - fromEnd);
    try { el.setSelectionRange(pos, pos); } catch (e) {}
  });
});

/* Sliders <-> fields (two-way sync) */
document.querySelectorAll('input.slider').forEach(sl => {
  sl.addEventListener('input', () => {
    const src = document.getElementById(sl.dataset.for);
    if (!src) return;
    src.value = src.classList.contains('money') ? (+sl.value).toLocaleString('en-AU') : sl.value;
    src.dispatchEvent(new Event('input', { bubbles: true }));
  });
});
function syncSliders() {
  document.querySelectorAll('input.slider').forEach(sl => {
    const src = document.getElementById(sl.dataset.for);
    if (!src) return;
    const v = src.classList.contains('money') ? parseMoney(src.value) : +src.value;
    if (isFinite(v)) sl.value = v;
  });
}
// Keep any slider in step with its field as the user types
document.addEventListener('input', (e) => {
  const id = e.target.id;
  if (!id || e.target.classList.contains('slider')) return;
  document.querySelectorAll(`input.slider[data-for="${id}"]`).forEach(sl => {
    const v = e.target.classList.contains('money') ? parseMoney(e.target.value) : +e.target.value;
    if (isFinite(v)) sl.value = v;
  });
});

/* Steppers (− / +) */
document.querySelectorAll('.step-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const el = document.getElementById(btn.dataset.for);
    if (!el) return;
    const step = +btn.dataset.step;
    let v = (+el.value || 0) + step;
    if (el.min !== '') v = Math.max(+el.min, v);
    if (el.max !== '') v = Math.min(+el.max, v);
    el.value = Math.abs(step) < 1 ? +v.toFixed(2) : Math.round(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
});

/* CTA chips — jump between calculators carrying values across */
document.querySelectorAll('.cta-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    (chip.dataset.map || '').split(',').filter(Boolean).forEach(pair => {
      const [srcId, dstId] = pair.split(':');
      const src = document.getElementById(srcId);
      const dst = document.getElementById(dstId);
      if (!src || !dst) return;
      const v = parseMoney(src.tagName === 'INPUT' ? src.value : src.textContent);
      if (!v) return;
      dst.value = dst.classList.contains('money') ? v.toLocaleString('en-AU') : v;
      dst.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const tabBtn = document.querySelector(`.tab[data-tab="${chip.dataset.goto}"]`);
    if (tabBtn) tabBtn.click();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

/* Hero count-up animation */
const heroAnim = { raf: 0, settle: 0, last: {} };
function setMoneyAnimated(el, value) {
  if (!isFinite(value)) {
    el.textContent = '—';
    el.dataset.result = '—';
    return;
  }
  const formatted = fmt2.format(value);
  // Commit the result immediately. The count-up paints on the next frame,
  // so anything that reads textContent now (the pinned bar) would otherwise
  // keep the previous figure.
  el.dataset.result = formatted;
  const from = heroAnim.last[el.id];
  heroAnim.last[el.id] = value;
  // Skip the animation for first paint, tiny deltas, or hidden tabs
  // (rAF is throttled in background tabs and the value would stall mid-count).
  if (from == null || Math.abs(value - from) < 0.005 || document.hidden) {
    el.textContent = formatted;
    return;
  }
  cancelAnimationFrame(heroAnim.raf);
  clearTimeout(heroAnim.settle);
  const t0 = performance.now(), dur = 320, diff = value - from;
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt2.format(from + diff * e);
    if (k < 1) heroAnim.raf = requestAnimationFrame(tick);
  };
  heroAnim.raf = requestAnimationFrame(tick);
  // Guarantee the exact final value lands even if rAF is throttled
  heroAnim.settle = setTimeout(() => { el.textContent = formatted; }, dur + 80);
}

/* Phone layout: collapsed input cards + pinned primary result.
   Calculation IDs stay put; this only mirrors values into card summaries
   and moves the hero above the inputs on narrow screens. */
const PHONE_LAYOUT = window.matchMedia('(max-width: 720px)');

function moneyCard(id, emptyLabel) {
  const el = document.getElementById(id);
  if (!el) return emptyLabel || '—';
  const raw = (el.value || '').trim();
  if (!raw) return emptyLabel || '—';
  const n = parseMoney(raw);
  return n ? '$' + n.toLocaleString('en-AU') : (emptyLabel || '—');
}
function rateCard(id) {
  const el = document.getElementById(id);
  const n = el ? +el.value : NaN;
  return isFinite(n) ? n.toFixed(2) + '%' : '—';
}
function termCard(yearsId, monthsId) {
  const y = +(document.getElementById(yearsId) || {}).value || 0;
  const m = +(document.getElementById(monthsId) || {}).value || 0;
  if (y <= 0 && m <= 0) return '—';
  const parts = [];
  if (y > 0) parts.push(y + (y === 1 ? ' year' : ' years'));
  if (m > 0) parts.push(m + (m === 1 ? ' month' : ' months'));
  return parts.join(' ');
}
function activeSegText(scope, attr) {
  const btn = document.querySelector(`${scope} [${attr}].active`);
  return btn ? btn.textContent.trim() : '—';
}
function setCardValue(id, text) {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

function syncInputCards() {
  setCardValue('ln-type-card-value', lnType === 'existing' ? 'Existing loan' : 'New loan');
  setCardValue('ln-amount-card-value', moneyCard('ln-amount'));
  setCardValue('ln-rate-card-value', rateCard('ln-rate'));
  setCardValue('ln-term-card-value', termCard('ln-term', 'ln-term-months'));
  const payRaw = (document.getElementById('ln-payment').value || '').trim();
  setCardValue('ln-payment-card-value', payRaw ? moneyCard('ln-payment') : (lnType === 'new' ? 'Auto-calculated' : 'Required'));
  setCardValue('ln-freq-card-value', lnFreq.charAt(0).toUpperCase() + lnFreq.slice(1));
  setCardValue('ln-ptype-card-value', lnPtype === 'io' ? 'Interest only' : 'Principal & Interest');
  const start = document.getElementById('ln-start').value;
  setCardValue('ln-start-card-value', start || 'Optional');
  setCardValue('ln-extra-card-value', moneyCard('ln-extra', 'None'));
  setCardValue('ln-offset-card-value', moneyCard('ln-offset', 'None'));
  const rate2 = (document.getElementById('ln-rate2').value || '').trim();
  setCardValue('ln-compare-card-value', rate2 ? rateCard('ln-rate2') : 'Off');
  setCardValue('ln-extras-card-value', lnExtras.length ? lnExtras.length + (lnExtras.length === 1 ? ' extra' : ' extras') : 'None');
  setCardValue('ln-rates-card-value', lnRates.length ? lnRates.length + (lnRates.length === 1 ? ' change' : ' changes') : 'None');
  const ioY = +document.getElementById('ln-io-years').value || 0;
  const ioM = +document.getElementById('ln-io-months').value || 0;
  setCardValue('ln-io-card-value', (ioY || ioM) ? termCard('ln-io-years', 'ln-io-months') : 'None');
  setCardValue('ln-prop-card-value', moneyCard('ln-prop-value', 'None'));
  setCardValue('ln-verifier-card-value', moneyCard('ln-charge', 'Optional'));

  setCardValue('sd-price-card-value', moneyCard('sd-price'));
  const stateSel = document.getElementById('sd-state');
  setCardValue('sd-state-card-value', stateSel ? stateSel.value : '—');
  setCardValue('sd-buyer-card-value', activeSegText('#stamp', 'data-buyer'));
  const foreignOn = document.getElementById('sd-foreign') && document.getElementById('sd-foreign').checked;
  setCardValue('sd-foreign-card-value', foreignOn ? 'On' : 'Off');
  const saPropSel = document.getElementById('sd-sa-prop');
  const saPropLabels = { established: 'Established home', new: 'New home', offplan: 'Off-the-plan apartment', vacant: 'Vacant land' };
  setCardValue('sd-sa-prop-card-value', saPropSel ? (saPropLabels[saPropSel.value] || saPropSel.value) : '—');

  setCardValue('bp-income-card-value', moneyCard('bp-income'));
  setCardValue('bp-income2-card-value', moneyCard('bp-income2', '$0'));
  setCardValue('bp-household-card-value', activeSegText('#borrow', 'data-household'));
  setCardValue('bp-expenses-card-value', moneyCard('bp-expenses'));
  setCardValue('bp-debts-card-value', moneyCard('bp-debts', 'None'));
  const helpOn = document.getElementById('bp-help') && document.getElementById('bp-help').checked;
  const help2On = bpHousehold === 'couple' && document.getElementById('bp-help2') && document.getElementById('bp-help2').checked;
  const cardsAmt = num('bp-cards');
  const extraBits = [];
  if (helpOn || help2On) extraBits.push('HELP');
  if (cardsAmt > 0) extraBits.push(fmt.format(cardsAmt) + ' cards');
  setCardValue('bp-extra-debts-card-value', extraBits.length ? extraBits.join(' · ') : 'None');
  setCardValue('bp-deps-card-value', String(+document.getElementById('bp-deps').value || 0));
  setCardValue('bp-rate-card-value', rateCard('bp-rate'));
  setCardValue('bp-term-card-value', termCard('bp-term', 'bp-term-months'));

  setCardValue('lmi-price-card-value', moneyCard('lmi-price'));
  setCardValue('lmi-deposit-card-value', moneyCard('lmi-deposit'));
}

function syncDesktopInputCards() {
  // Closed <details> hide their body in modern browsers even if CSS sets
  // display on the children, so desktop keeps the original always-open fields
  // by opening the wrapper cards.
  const desktop = !PHONE_LAYOUT.matches;
  document.querySelectorAll('details.input-card:not(.opt-section)').forEach(card => {
    card.open = desktop;
  });
}

function layoutPinnedHero() {
  const phone = PHONE_LAYOUT.matches;
  document.body.classList.toggle('phone-layout', phone);
  syncDesktopInputCards();
  document.querySelectorAll('.panel').forEach(panel => {
    const grid = panel.querySelector(':scope > .panel-grid');
    const results = grid ? grid.querySelector(':scope > .results') : null;
    if (!grid || !results) return;
    const hero = panel.querySelector('.result-card.primary');
    if (!hero) return;
    if (phone) {
      if (hero.parentElement !== panel) panel.insertBefore(hero, panel.firstChild);
      hero.classList.add('is-pinned');
    } else {
      if (hero.parentElement !== results) results.insertBefore(hero, results.firstChild);
      hero.classList.remove('is-pinned');
    }
  });
  updateMiniBar();
}

document.addEventListener('input', syncInputCards);
document.addEventListener('change', syncInputCards);
document.addEventListener('click', (e) => {
  if (e.target.closest('.seg, .step-btn, .tab, .add-event, .remove-event')) {
    requestAnimationFrame(syncInputCards);
  }
});
if (PHONE_LAYOUT.addEventListener) PHONE_LAYOUT.addEventListener('change', layoutPinnedHero);
else if (PHONE_LAYOUT.addListener) PHONE_LAYOUT.addListener(layoutPinnedHero);

/* Mobile mini-bar — mirrors the active panel's primary result while it's off-screen */
let miniCard = null;
let miniTick = false;
function updateMiniBar() {
  const bar = document.getElementById('mini-bar');
  if (!bar) return;
  const panel = document.querySelector('.panel.active');
  const card = panel ? panel.querySelector('.result-card.primary') : null;
  miniCard = (card && card.style.display !== 'none') ? card : null;
  if (!miniCard) { bar.hidden = true; return; }
  const label = miniCard.querySelector('.label');
  const value = miniCard.querySelector('.value');
  document.getElementById('mini-label').textContent = label ? label.textContent.trim() : '';
  // dataset.result is the figure just calculated. textContent can still be
  // the previous repayment while the hero count-up is in flight.
  document.getElementById('mini-value').textContent = value
    ? (value.dataset.result || value.textContent.trim())
    : '';
  refreshMiniBarVisibility();
}
function refreshMiniBarVisibility() {
  const bar = document.getElementById('mini-bar');
  if (!bar || !miniCard) return;
  const r = miniCard.getBoundingClientRect();
  const inView = r.bottom > 0 && r.top < window.innerHeight;
  // Also hide near the very bottom of the page so the bar never sits on
  // top of the footer / assumptions the user is trying to read.
  const nearBottom = window.scrollY + window.innerHeight >= document.body.scrollHeight - 120;
  bar.hidden = inView || nearBottom;
}
['scroll', 'resize'].forEach(ev => window.addEventListener(ev, () => {
  if (miniTick) return;
  miniTick = true;
  setTimeout(() => { miniTick = false; refreshMiniBarVisibility(); }, 120);
}, { passive: true }));

/* ---------- Theme toggle (light / dark, persisted) ---------- */
function applyThemeIcon() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.getElementById('theme-icon-moon').hidden = dark;
  document.getElementById('theme-icon-sun').hidden = !dark;
  document.getElementById('theme-btn').setAttribute('aria-label',
    dark ? 'Switch to light mode' : 'Switch to dark mode');
}
document.getElementById('theme-btn').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('lnTheme', next); } catch (e) {}
  applyThemeIcon();
});
// Follow system changes until the user explicitly picks a theme
if (window.matchMedia) {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    let stored = null;
    try { stored = localStorage.getItem('lnTheme'); } catch (err) {}
    if (stored !== 'light' && stored !== 'dark') {
      document.documentElement.setAttribute('data-theme', e.matches ? 'dark' : 'light');
      applyThemeIcon();
    }
  });
}
applyThemeIcon();

/* ---------- Print: expand collapsed sections so their content renders ---------- */
let printOpenedDetails = [];
window.addEventListener('beforeprint', () => {
  printOpenedDetails = Array.from(document.querySelectorAll('details:not([open])'));
  printOpenedDetails.forEach(d => { d.open = true; });
});
window.addEventListener('afterprint', () => {
  printOpenedDetails.forEach(d => { d.open = false; });
  printOpenedDetails = [];
});

/* ---------- Initial render ---------- */
SHARE.hydrate();
updateLoanModeUI();
formatAllMoney();
syncSliders();
calcLoan();
calcStampDuty();
calcBorrowing();
calcLMI();
SHARE.updateHash();
syncInputCards();
layoutPinnedHero();
updateMiniBar();
