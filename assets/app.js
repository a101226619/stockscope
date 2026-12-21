document.querySelectorAll("[data-year]").forEach(el => el.textContent = new Date().getFullYear());

// Tools initialize only on their corresponding pages. No external APIs.
(function () {
  // 以「NT$」標示新台幣，避免與美元符號混淆
  const money = n => (n < 0 ? "-NT$" : "NT$") + Math.round(Math.abs(n)).toLocaleString("en-US");
  const wan = v => {
    if (v >= 1e8) return (v / 1e8).toFixed(1).replace(/\.0$/, "") + "億";
    if (v >= 1e4) return Math.round(v / 1e4) + "萬";
    return Math.round(v).toLocaleString("en-US");
  };

  // 每月底投入、每月複利：月率 = (1+年化率)^(1/12) - 1
  const simulate = (monthly, initial, years, rate) => {
    const r = Math.pow(1 + rate / 100, 1 / 12) - 1;
    const series = [];
    let total = initial;
    for (let m = 0; m <= years * 12; m++) {
      if (m > 0) total = total * (1 + r) + monthly;
      if (m % 12 === 0) series.push({ year: m / 12, total, principal: initial + monthly * m });
    }
    return series;
  };

  const calc = document.querySelector("[data-calculator]");
  if (calc) {
    const names = ["monthly", "years", "rate", "initial"];
    const fields = names.map(k => calc.querySelector('[name="' + k + '"]'));
    const out = sel => calc.querySelector(sel);
    const outputs = ["[data-total]", "[data-principal]", "[data-profit]"];
    const clearResults = () => {
      outputs.forEach(s => out(s).textContent = "—");
      out("[data-period]").textContent = "";
      out("[data-chart]").innerHTML = '<p class="chart-empty">修正輸入後即會重新計算。</p>';
      const sc = out("[data-scenarios]"); if (sc) sc.innerHTML = "";
      const tb = out("[data-table]"); if (tb) tb.innerHTML = "";
      calc.classList.add("is-invalid");
    };
    const validate = () => {
      const [monthly, years, rate, initial] = fields.map(f => Number(f.value));
      const problems = [];
      fields.forEach(f => f.removeAttribute("aria-invalid"));
      const bad = (i, msg) => { fields[i].setAttribute("aria-invalid", "true"); problems.push(msg); };
      if (fields[0].value === "" || !fields[0].checkValidity() || monthly < 0) bad(0, "每月投入需為 0 以上的數字");
      if (fields[1].value === "" || !fields[1].checkValidity() || !Number.isInteger(years) || years < 1 || years > 40) bad(1, "投資年數需為 1–40 的整數");
      if (fields[2].value === "" || !fields[2].checkValidity() || rate < -30 || rate > 30) bad(2, "假設報酬率需介於 -30% 至 30%");
      if (fields[3].value === "" || !fields[3].checkValidity() || initial < 0) bad(3, "初始投入需為 0 以上的數字");
      return { ok: problems.length === 0, problems, monthly, years, rate, initial };
    };
    const render = () => {
      const v = validate();
      if (!v.ok) {
        out("[data-error]").textContent = "請修正：" + v.problems.join("；") + "。";
        clearResults();
        return;
      }
      out("[data-error]").textContent = "";
      calc.classList.remove("is-invalid");
      const { monthly, years, rate, initial } = v;
      const series = simulate(monthly, initial, years, rate);
      const end = series[series.length - 1];
      const profit = end.total - end.principal;
      out("[data-total]").textContent = money(end.total);
      out("[data-principal]").textContent = money(end.principal);
      const pEl = out("[data-profit]");
      pEl.textContent = (profit > 0 ? "+" : "") + money(profit);
      pEl.classList.toggle("loss", profit < 0);
      out("[data-period]").textContent = years + " 年・假設年化 " + rate + "%";

      // SVG 折線圖
      const W = 720, H = 300, L = 64, R = 70, T = 22, B = 42;
      const max = Math.max(1, ...series.flatMap(d => [d.total, d.principal]));
      const x = i => L + (W - L - R) * i / (series.length - 1);
      const y = val => H - B - (H - T - B) * val / max;
      const poly = k => series.map((d, i) => x(i).toFixed(1) + "," + y(d[k]).toFixed(1)).join(" ");
      const grid = Array.from({ length: 5 }, (_, i) => {
        const val = max * i / 4, yy = y(val);
        return `<line x1="${L}" y1="${yy}" x2="${W - R}" y2="${yy}" stroke="#294056" stroke-dasharray="4 6"/><text x="${L - 9}" y="${yy + 4}" text-anchor="end" fill="#9bb0c3" font-size="12">${wan(val)}</text>`;
      }).join("");
      const step = Math.max(1, Math.ceil(years / 5));
      const ticks = series.filter((d, i) => i === 0 || i === series.length - 1 || i % step === 0)
        .map(d => `<text x="${x(d.year)}" y="${H - 14}" text-anchor="middle" fill="#9bb0c3" font-size="12">${d.year}年</text>`).join("");
      const dots = series.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.total)}" r="6" fill="transparent"><title>第 ${d.year} 年：預估資產 ${money(d.total)}，累積本金 ${money(d.principal)}</title></circle>`).join("");
      const ex = x(series.length - 1);
      const endLabel = `<circle cx="${ex}" cy="${y(end.total)}" r="5" fill="#67e5c4"/><text x="${ex + 8}" y="${y(end.total) + 4}" fill="#67e5c4" font-size="12" font-weight="700">${wan(end.total)}</text><text x="${ex + 8}" y="${y(end.principal) + 4}" fill="#8fa9cc" font-size="12">${wan(end.principal)}</text>`;
      out("[data-chart]").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${years} 年預估資產與累積本金成長折線圖">${grid}<polyline points="${poly("principal")}" fill="none" stroke="#6f8db6" stroke-width="3" stroke-linejoin="round"/><polyline points="${poly("total")}" fill="none" stroke="#67e5c4" stroke-width="4" stroke-linejoin="round"/>${dots}${endLabel}${ticks}</svg>`;

      // 不同報酬率情境：同樣投入，結果差多少
      const sc = out("[data-scenarios]");
      if (sc) {
        const rates = [...new Set([-5, 0, 4, 7, 10, rate])].sort((a, b) => a - b);
        sc.innerHTML = rates.map(rt => {
          const e = simulate(monthly, initial, years, rt).pop();
          const diff = e.total - e.principal;
          return `<tr class="${rt === rate ? "current" : ""}"><td>${rt}%${rt === rate ? "（目前）" : ""}</td><td>${money(e.total)}</td><td class="${diff < 0 ? "loss" : ""}">${diff > 0 ? "+" : ""}${money(diff)}</td></tr>`;
        }).join("");
      }
      // 逐年明細
      const tb = out("[data-table]");
      if (tb) {
        tb.innerHTML = series.slice(1).map(d => `<tr><td>第 ${d.year} 年</td><td>${money(d.principal)}</td><td>${money(d.total)}</td><td class="${d.total - d.principal < 0 ? "loss" : ""}">${money(d.total - d.principal)}</td></tr>`).join("");
      }
    };
    fields.forEach(f => f.addEventListener("input", render));
    calc.querySelectorAll("[data-preset]").forEach(btn => btn.addEventListener("click", () => {
      const [m, i, yr, rt] = btn.dataset.preset.split(",");
      [["monthly", m], ["initial", i], ["years", yr], ["rate", rt]].forEach(([k, val]) => calc.querySelector('[name="' + k + '"]').value = val);
      render();
    }));
    render();
  }

  const cmp = document.querySelector("[data-compare]");
  if (cmp) {
    // 總費用率：發行商官方資料，查證日期見 compare.html 頁尾。會變動，請以官方為準。
    const data = {
      QQQ: { name: "Invesco QQQ", issuer: "Invesco", index: "Nasdaq-100", scope: "Nasdaq 掛牌的大型非金融企業", focus: "科技與成長型企業權重較突出；成交量大，常見於短線交易", fee: 0.18, risk: "產業集中、估值波動與市場下跌風險" },
      QQQM: { name: "Invesco NASDAQ 100 ETF", issuer: "Invesco", index: "Nasdaq-100", scope: "Nasdaq 掛牌的大型非金融企業", focus: "與 QQQ 追蹤同一指數，費用率較低、每股價格較低", fee: 0.15, risk: "產業集中、估值波動與市場下跌風險" },
      VOO: { name: "Vanguard S&P 500 ETF", issuer: "Vanguard", index: "S&P 500", scope: "美國大型上市企業", focus: "跨多個產業的大型股配置", fee: 0.03, risk: "美國大型股市場風險與大型企業集中風險" },
      SPY: { name: "SPDR S&P 500 ETF Trust", issuer: "State Street", index: "S&P 500", scope: "美國大型上市企業", focus: "歷史最久的美國 ETF，成交量與選擇權市場深", fee: 0.0945, risk: "美國大型股市場風險與大型企業集中風險" }
    };
    const per = 100000; // 每投資 NT$10 萬
    const sels = [...cmp.querySelectorAll("select")];
    const render = () => {
      cmp.querySelector("[data-output]").innerHTML = sels.map((sel, i) => {
        const symbol = sel.value, d = data[symbol];
        return `<section class="compare-item"><span class="tag">ETF ${i + 1}</span><h3>${symbol}</h3><p>${d.name}</p><dl><dt>追蹤指數</dt><dd>${d.index}</dd><dt>投資範圍</dt><dd>${d.scope}</dd><dt>主要特色</dt><dd>${d.focus}</dd><dt>總費用率（每年）</dt><dd><strong class="fee">${d.fee}%</strong> <span class="muted">≈ 每投資 NT$10 萬，一年約 NT$${Math.round(per * d.fee / 100)}</span></dd><dt>需要留意的風險</dt><dd>${d.risk}</dd></dl></section>`;
      }).join("");
      const a = data[sels[0].value], b = data[sels[1].value];
      let msg;
      if (sels[0].value === sels[1].value) msg = "目前選擇相同標的，請更換其中一檔以比較差異。";
      else if (a.index === b.index) {
        const lo = a.fee <= b.fee ? sels[0].value : sels[1].value;
        const gap = Math.abs(a.fee - b.fee);
        msg = `兩檔追蹤相同指數（${a.index}），持股幾乎相同；主要差在費用：${lo} 每年少約 ${+gap.toFixed(4)}%，每 NT$10 萬約差 NT$${Math.round(per * gap / 100)}。仍須自行查證流動性與基金文件。`;
      } else msg = `兩檔追蹤不同指數（${a.index} vs ${b.index}），持股範圍與產業配置不同，波動程度也可能不同。`;
      cmp.querySelector("[data-same]").textContent = msg;
    };
    sels.forEach(s => s.addEventListener("change", render));
    render();
  }
})();
