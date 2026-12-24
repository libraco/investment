// Danh mục crypto: số lượng coin, giá CoinGecko, sức khoẻ phân bổ (bảng `crypto_nam_giu`, xem crypto.sql)
window.initCrypto = function ({ supabaseClient, userId, formatCurrency }) {
    const $ = id => document.getElementById(id);
    const form = $('cryptoForm');
    const GECKO = 'https://api.coingecko.com/api/v3';
    const CACHE = 'cryptoCache:' + userId;
    const OTHER = 'other';
    const STABLE = 'stable';
    const STABLECOINS = ['tether', 'usd-coin', 'dai', 'first-digital-usd', 'ethena-usde', 'usds'];
    const GROUPS = [
        ['bitcoin', 'Vàng kỹ thuật số (BTC)'],
        ['ethereum', 'Smart contract (ETH, STETH)'],
        ['solana', 'Hạ tầng Layer 1 (SOL)'],
        ['binancecoin', 'Sàn giao dịch (BNB)'],
        ['chainlink', 'Hạ tầng Oracle (LINK)'],
        ['near', 'Hạ tầng AI (NEAR)'],
        [OTHER, 'Đầu tư mạo hiểm (coin khác)']
    ];
    // Bản stake / bọc của một coin được tính chung lớp tài sản với coin gốc
    const ALIASES = {
        'staked-ether': 'ethereum', 'wrapped-steth': 'ethereum', 'wrapped-eeth': 'ethereum', 'rocket-pool-eth': 'ethereum', weth: 'ethereum',
        'wrapped-bitcoin': 'bitcoin', 'binance-staked-sol': 'solana', 'jito-staked-sol': 'solana'
    };
    const DEFAULT_TARGETS = { bitcoin: 60.7, ethereum: 22.3, solana: 4.9, binancecoin: 4.2, chainlink: 4.0, near: 2.4, other: 1.5 };

    let holdings = [];
    let targets = { ...DEFAULT_TARGETS };
    let market = {};     // { coin_id: dữ liệu CoinGecko }
    let rate = null;     // số VND đổi 1 USD
    let mood = [];       // chỉ số Sợ hãi & Tham lam, mới nhất trước
    let capital = null;  // mục "Vốn" (VND) của kỳ mới nhất trong bảng tài sản
    let updatedAt = null;
    let editingId = null;
    let chart = null;

    try {
        ({ market = {}, rate = null, mood = [], updatedAt = null } = JSON.parse(localStorage.getItem(CACHE)) || {});
    } catch (error) { /* bộ nhớ tạm hỏng thì lấy lại từ đầu */ }

    const isHidden = () => formatCurrency(1) === '•••';
    const number = (value, digits) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
    const usd = value => (isHidden() ? '•••' : (value < 0 ? '-$' : '$') + number(Math.abs(value), Math.abs(value) >= 1000 ? 0 : 2));
    const vnd = value => (rate ? (isHidden() ? '•••' : formatCurrency(Math.round(value * rate))) + ' đ' : '—');
    const price = value => '$' + number(value, value >= 100 ? 2 : value >= 1 ? 3 : 6);
    const percent = value => (Number.isFinite(value) ? (value > 0 ? '+' : '') + value.toFixed(2) + '%' : '—');
    const trendOf = value => (value > 0.005 ? 'gain' : value < -0.005 ? 'loss' : 'flat');
    const groupOf = coin => {
        const id = ALIASES[coin] || coin;
        return STABLECOINS.includes(id) ? STABLE : GROUPS.some(g => g[0] === id) ? id : OTHER;
    };

    function setStatus(message) {
        $('cryptoStatus').textContent = message;
    }

    function describeError(error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
            return 'Chưa có bảng lưu coin. Hãy chạy file crypto.sql trong Supabase (SQL Editor), rồi tải lại trang.';
        }
        return 'Lỗi danh mục crypto: ' + error.message;
    }

    function el(tag, text, className, trend) {
        const node = document.createElement(tag);
        if (text !== undefined) node.textContent = text;
        if (className) node.className = className;
        if (trend) node.dataset.trend = trend;
        return node;
    }

    // ----- Tính toán -----
    function summarize() {
        const coins = holdings.map(h => {
            const m = market[h.coin_id];
            const now = m?.current_price ?? null;
            const value = now === null ? 0 : h.quantity * now;
            const cost = h.avg_cost > 0 ? h.quantity * h.avg_cost : null;
            const change = key => m?.[`price_change_percentage_${key}_in_currency`];
            return {
                ...h, now, value, cost,
                image: m?.image,
                profit: cost !== null && now !== null ? value - cost : null,
                day: change('24h'), week: change('7d'), month: change('30d'),
                spark: m?.sparkline_in_7d?.price || [],
                group: groupOf(h.coin_id)
            };
        }).sort((a, b) => b.value - a.value);

        const total = coins.reduce((sum, c) => sum + c.value, 0);
        const weights = {};
        for (const c of coins) {
            c.weight = total ? c.value / total * 100 : 0;
            weights[c.group] = (weights[c.group] || 0) + c.weight;
        }

        for (const c of coins) {
            const gap = (weights[c.group] || 0) - (targets[c.group] || 0);
            const loss = c.profit !== null ? c.profit / c.cost * 100 : null;
            const reasons = [];
            let level = 0;
            if (loss !== null && loss <= -30) { level = 2; reasons.push(`lỗ ${Math.abs(loss).toFixed(0)}% so giá mua`); }
            if (c.week <= -20) { level = 2; reasons.push(`giảm ${Math.abs(c.week).toFixed(0)}% trong 7 ngày`); }
            else if (c.week <= -10) { level = Math.max(level, 1); reasons.push(`giảm ${Math.abs(c.week).toFixed(0)}% trong 7 ngày`); }
            if (c.group !== STABLE && Math.abs(gap) > 5) {
                level = Math.max(level, 1);
                reasons.push(`nhóm ${gap > 0 ? 'vượt' : 'thiếu'} ${Math.abs(gap).toFixed(1)} điểm % so chuẩn`);
            }
            if (c.now === null) { level = 1; reasons.push('chưa lấy được giá'); }
            c.level = level;
            c.reason = reasons.join('; ') || 'Ổn';
        }

        // Giá trị cách đây một khoảng, suy ngược từ % thay đổi của từng coin (giữ nguyên số lượng)
        const changeOf = key => {
            const known = coins.filter(c => c.value && Number.isFinite(c[key]));
            const now = known.reduce((s, c) => s + c.value, 0);
            const before = known.reduce((s, c) => s + c.value / (1 + c[key] / 100), 0);
            return before ? { money: now - before, pct: (now / before - 1) * 100 } : null;
        };

        const drift = [...GROUPS.map(g => g[0]), STABLE]
            .reduce((sum, id) => sum + Math.abs((weights[id] || 0) - (targets[id] || 0)), 0) / 2;
        const red = coins.filter(c => c.level === 2).length;
        const score = total ? Math.max(0, Math.round(100 - drift - Math.min(20, red * 5))) : null;

        return { coins, total, weights, drift, red, score, changeOf };
    }

    // ----- Hiển thị -----
    function kpi(label, main, sub, trend) {
        const col = el('div', undefined, 'col-6 col-lg-3');
        const box = el('div', undefined, 'crypto-box');
        box.append(el('small', label, 'text-muted'), el('div', main, 'crypto-big', trend), el('small', sub, 'text-muted'));
        col.appendChild(box);
        return col;
    }

    function renderKpis(s) {
        const day = s.changeOf('day');
        const week = s.changeOf('week');
        const month = s.changeOf('month');
        const withCost = s.coins.filter(c => c.profit !== null);
        const cost = withCost.reduce((sum, c) => sum + c.cost, 0);
        const profit = withCost.reduce((sum, c) => sum + c.profit, 0);
        const scoreText = s.score === null ? '—' : s.score + '/100';
        const verdict = s.score === null ? 'chưa có dữ liệu' : s.score >= 80 ? 'Khoẻ' : s.score >= 60 ? 'Cần chú ý' : 'Cần xem lại';

        $('cryptoKpis').replaceChildren(
            kpi('Tổng giá trị', usd(s.total), '≈ ' + vnd(s.total)),
            kpi('Biến động 24 giờ', day ? percent(day.pct) : '—',
                `7 ngày ${percent(week?.pct)} · 30 ngày ${percent(month?.pct)}`, day ? trendOf(day.pct) : null),
            kpi('Lãi/lỗ so giá mua', withCost.length ? usd(profit) : '—',
                withCost.length ? `${percent(profit / cost * 100)} · ≈ ${vnd(profit)}` : 'nhập giá mua để tính', withCost.length ? trendOf(profit) : null),
            kpi('Sức khoẻ danh mục', scoreText, `${verdict} · lệch chuẩn ${s.drift.toFixed(1)}%`)
        );
    }

    function moodName(value) {
        return value < 25 ? 'Sợ hãi tột độ' : value < 45 ? 'Sợ hãi' : value <= 55 ? 'Trung lập' : value <= 75 ? 'Tham lam' : 'Tham lam tột độ';
    }

    function renderMood(s) {
        const box = $('cryptoMood');
        box.replaceChildren(el('small', 'Tâm lý thị trường (Sợ hãi & Tham lam)', 'text-muted'));
        if (!mood.length) {
            box.appendChild(el('div', 'Chưa lấy được chỉ số.'));
            return;
        }
        const value = mood[0];
        const bar = el('div', undefined, 'crypto-bar');
        const fill = el('span');
        fill.style.width = value + '%';
        bar.appendChild(fill);
        const past = index => (mood[index] !== undefined ? `${mood[index]} (${moodName(mood[index]).toLowerCase()})` : '—');
        const venture = (s.weights[OTHER] || 0) - targets[OTHER];

        let advice = 'Thị trường cân bằng. Giữ kế hoạch phân bổ.';
        if (value < 25) advice = 'Đám đông đang rất sợ. Dễ bán tháo theo cảm xúc: xem lại kế hoạch trước khi hành động.';
        else if (value < 45) advice = 'Đám đông đang thận trọng. So tỷ trọng với chuẩn thay vì nhìn giá từng ngày.';
        else if (value > 75) advice = 'Đám đông đang rất hưng phấn. Cẩn trọng khi mua đuổi.';
        else if (value > 55) advice = 'Đám đông đang lạc quan. Kiểm tra xem coin mạo hiểm có vượt chuẩn không.';
        if (value > 55 && venture > 0.5) advice += ` Coin mạo hiểm đang vượt chuẩn ${venture.toFixed(1)} điểm %.`;

        box.append(
            el('div', `${value}/100 · ${moodName(value)}`, 'crypto-big'),
            bar,
            el('small', `7 ngày trước: ${past(7)} · 30 ngày trước: ${past(30)}`, 'text-muted d-block'),
            el('div', advice, 'mt-2')
        );
    }

    function renderStress(s) {
        const drop = Number($('cryptoDrop').value);
        const risky = s.total * (1 - (s.weights[STABLE] || 0) / 100);
        const loss = risky * drop / 100;
        $('cryptoDropLabel').textContent = `Nếu mọi coin (trừ stablecoin) giảm ${drop}%`;
        $('cryptoDropResult').textContent = s.total
            ? `Mất ${usd(loss)} (≈ ${vnd(loss)}), còn ${usd(s.total - loss)} (≈ ${vnd(s.total - loss)})`
            : 'Chưa có dữ liệu.';
    }

    function renderCards(s) {
        const marks = [['●', 'Ổn'], ['▲', 'Chú ý'], ['✕', 'Kiểm tra']];
        $('cryptoCards').replaceChildren(...s.coins.map(c => {
            const col = el('div', undefined, 'col-6 col-md-4 col-xl-3');
            const box = el('div', undefined, 'crypto-box crypto-coin level-' + c.level);
            const head = el('div', undefined, 'd-flex align-items-center gap-2');
            if (c.image?.startsWith('https://')) {
                const image = el('img');
                image.src = c.image;
                image.alt = '';
                head.appendChild(image);
            }
            head.append(el('strong', c.symbol), el('span', `${marks[c.level][0]} ${marks[c.level][1]}`, 'crypto-light ms-auto'));
            box.append(
                head,
                el('div', usd(c.value), 'crypto-big'),
                el('small', `${c.weight.toFixed(1)}% danh mục · 24h ${percent(c.day)}`, 'd-block'),
                el('small', c.reason, 'd-block text-muted')
            );
            col.appendChild(box);
            return col;
        }));
    }

    function renderAllocation(s) {
        const rows = [...GROUPS];
        if (s.weights[STABLE]) rows.push([STABLE, 'Stablecoin']);
        // Gốc tính là tổng vốn; chưa có mục "Vốn" thì dùng giá trị crypto quy đổi
        const base = capital > 0 ? capital : rate ? s.total * rate : 0;
        const amountOf = value => (isHidden() ? '•••' : formatCurrency(Math.round(value))) + ' đ';
        $('cryptoAllocBase').textContent = base ? `(theo ${capital > 0 ? 'tổng vốn' : 'giá trị crypto'} ${amountOf(base)})` : '';
        $('cryptoAllocBody').replaceChildren(...rows.map(([id, label]) => {
            const current = s.weights[id] || 0;
            const target = targets[id] || 0;
            const gap = current - target;
            const row = el('tr');
            const bar = el('div', undefined, 'crypto-bar');
            const fill = el('span');
            fill.style.width = Math.min(100, current) + '%';
            const mark = el('i');
            mark.style.left = Math.min(100, target) + '%';
            bar.append(fill, mark);
            const name = el('td', label);
            name.appendChild(bar);
            // Mọi lớp tài sản quy theo cùng một gốc: tỷ trọng × tổng vốn
            let action = '—';
            if (base > 0) {
                const have = Math.round(current / 100 * base);
                const goal = Math.round(target / 100 * base);
                const change = Math.abs(gap) < 1 ? 'Giữ'
                    : have > goal ? `Giảm ${amountOf(have - goal)}` : `Mua thêm ${amountOf(goal - have)}`;
                action = `Đang có ${amountOf(have)} / chuẩn ${amountOf(goal)} → ${change}`;
            }
            row.append(name, el('td', current.toFixed(1) + '%', 'text-end'), el('td', target.toFixed(1) + '%', 'text-end'),
                el('td', (gap > 0 ? '+' : '') + gap.toFixed(1), 'text-end'), el('td', action));
            return row;
        }));
    }

    function renderTable(s) {
        $('cryptoBody').replaceChildren(...s.coins.map(c => {
            const row = el('tr');
            row.append(
                el('td', `${c.symbol} · ${c.name}`),
                el('td', isHidden() ? '•••' : number(c.quantity, 8), 'text-end'),
                el('td', c.now === null ? '—' : price(c.now), 'text-end'),
                ...[c.day, c.week, c.month].map(v => el('td', percent(v), 'text-end', Number.isFinite(v) ? trendOf(v) : null)),
                el('td', c.avg_cost > 0 ? (isHidden() ? '•••' : price(c.avg_cost)) : '—', 'text-end'),
                el('td', c.profit === null ? '—' : `${usd(c.profit)} (${percent(c.profit / c.cost * 100)})`, 'text-end', c.profit === null ? null : trendOf(c.profit)),
                el('td', usd(c.value), 'text-end')
            );
            const actions = el('td', undefined, 'text-nowrap');
            const edit = el('button', 'Sửa', 'btn btn-sm me-1');
            edit.type = 'button';
            edit.addEventListener('click', () => openForm(c));
            const del = el('button', 'Xoá', 'btn btn-sm');
            del.type = 'button';
            del.addEventListener('click', () => remove(c));
            actions.append(edit, del);
            row.appendChild(actions);
            return row;
        }));
    }

    // Đường giá trị 7 ngày từ dữ liệu giá theo giờ, giữ nguyên số lượng đang có
    function renderChart(s) {
        const usable = s.coins.filter(c => c.spark.length);
        const length = usable.length ? Math.min(...usable.map(c => c.spark.length)) : 0;
        const points = Array.from({ length }, (_, i) =>
            usable.reduce((sum, c) => sum + c.quantity * c.spark[c.spark.length - length + i], 0));
        $('cryptoChartWrap').hidden = !length || isHidden();
        chart?.destroy();
        chart = null;
        if ($('cryptoChartWrap').hidden) return;

        const modern = document.documentElement.dataset.theme === 'modern';
        const end = updatedAt || Date.now();
        const labels = points.map((_, i) => new Date(end - (length - 1 - i) * 36e5).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }));
        chart = new Chart($('cryptoChart'), {
            type: 'line',
            data: { labels, datasets: [{ label: 'Giá trị danh mục (USD)', data: points, borderColor: modern ? '#00805a' : '#000', borderWidth: 2, pointRadius: 0, tension: 0.2 }] },
            options: {
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: item => usd(item.parsed.y) } } },
                scales: { x: { ticks: { maxTicksLimit: 8 }, grid: { display: false } }, y: { ticks: { callback: v => '$' + number(v, 0) } } }
            }
        });
    }

    // ----- Forecast: giá giả định -----
    const scenario = {};   // { coin_id: % tăng giảm }
    const trimmed = (value, digits) => String(Number(value.toFixed(digits)));

    function buildForecast(coins) {
        $('cryptoForecastBody').replaceChildren(...coins.map(c => {
            const row = el('tr');
            row.dataset.coin = c.coin_id;
            const input = (label, onInput) => {
                const td = el('td');
                const box = el('input', undefined, 'form-control form-control-sm crypto-input');
                Object.assign(box, { type: 'number', step: 'any' });
                box.setAttribute('aria-label', `${label} ${c.symbol}`);
                box.addEventListener('input', () => { onInput(box.value); updateForecast(summarize(), box); });
                td.appendChild(box);
                return td;
            };
            const percentCell = input('Phần trăm tăng giảm', value => {
                scenario[c.coin_id] = value === '' ? 0 : Math.max(-100, Number(value));
            });
            const priceCell = input('Giá giả định', value => {
                const now = market[c.coin_id]?.current_price;
                scenario[c.coin_id] = value === '' || !now ? 0 : (Math.max(0, Number(value)) / now - 1) * 100;
            });
            row.append(el('td', c.symbol), el('td', undefined, 'text-end'), percentCell, priceCell,
                el('td', undefined, 'text-end'), el('td', undefined, 'text-end'), el('td', undefined, 'text-end'));
            return row;
        }));
    }

    // Chỉ cập nhật con số; không ghi đè ô đang gõ
    function updateForecast(s, typing) {
        if ($('cryptoForecast').hidden) return;
        const body = $('cryptoForecastBody');
        const shown = [...body.rows].map(r => r.dataset.coin).sort().join();
        if (shown !== s.coins.map(c => c.coin_id).sort().join()) buildForecast(s.coins);

        const after = s.coins.map(c => ({ ...c, pct: scenario[c.coin_id] || 0 }))
            .map(c => ({ ...c, next: c.value * (1 + c.pct / 100) }));
        const total = after.reduce((sum, c) => sum + c.next, 0);

        for (const c of after) {
            const row = [...body.rows].find(r => r.dataset.coin === c.coin_id);
            const [, nowCell, pctCell, priceCell, valueCell, changeCell, weightCell] = row.cells;
            nowCell.textContent = c.now === null ? '—' : price(c.now);
            const pctBox = pctCell.firstChild;
            const priceBox = priceCell.firstChild;
            if (pctBox !== typing) pctBox.value = trimmed(c.pct, 2);
            if (priceBox !== typing && c.now !== null) priceBox.value = trimmed(c.now * (1 + c.pct / 100), 6);
            valueCell.textContent = usd(c.next);
            changeCell.textContent = usd(c.next - c.value);
            changeCell.dataset.trend = trendOf(c.next - c.value);
            weightCell.textContent = total ? (c.next / total * 100).toFixed(1) + '%' : '—';
        }

        const change = total - s.total;
        const withCost = after.filter(c => c.cost !== null && c.now !== null);
        const cost = withCost.reduce((sum, c) => sum + c.cost, 0);
        const profit = withCost.reduce((sum, c) => sum + c.next - c.cost, 0);
        const lines = [
            el('div', `${usd(total)} ≈ ${vnd(total)}`, 'crypto-big'),
            el('div', `${change < -0.005 ? 'Giảm' : 'Tăng'} ${usd(Math.abs(change))} (${percent(s.total ? change / s.total * 100 : 0)}) ≈ ${vnd(Math.abs(change))}`, undefined, trendOf(change))
        ];
        if (withCost.length) {
            lines.push(el('div', `Lãi/lỗ so giá mua khi đó: ${usd(profit)} (${percent(profit / cost * 100)})`, undefined, trendOf(profit)));
        }
        $('cryptoForecastTotal').replaceChildren(...lines);
    }

    function toggleForecast() {
        const box = $('cryptoForecast');
        box.hidden = !box.hidden;
        $('cryptoForecastBtn').setAttribute('aria-expanded', String(!box.hidden));
        if (!box.hidden) updateForecast(summarize());
    }

    function applyPreset(event) {
        const value = event.target.dataset.pct;
        if (value === undefined) return;
        for (const h of holdings) scenario[h.coin_id] = groupOf(h.coin_id) === STABLE ? 0 : Number(value);
        updateForecast(summarize());
    }

    function render() {
        const s = summarize();
        $('cryptoContent').hidden = !holdings.length;
        $('cryptoEmpty').hidden = holdings.length > 0;
        $('cryptoUpdated').textContent = updatedAt
            ? `Giá lúc ${new Date(updatedAt).toLocaleString('vi-VN')}` + (rate ? ` · 1 USD ≈ ${number(rate, 0)} đ` : '')
            : '';
        if (!holdings.length) return;
        renderKpis(s);
        renderMood(s);
        renderStress(s);
        renderCards(s);
        renderAllocation(s);
        renderTable(s);
        renderChart(s);
        updateForecast(s, document.activeElement);
    }

    // ----- Lấy giá. Chỉ gửi đi mã coin, không gửi số lượng -----
    async function getJson(url) {
        const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
    }

    async function loadCapital() {
        const { data, error } = await supabaseClient.from('taichinh').select('date, amount')
            .eq('user_id', userId).eq('category', 'Capital').order('date', { ascending: false }).limit(1);
        if (!error) capital = data.length ? Number(data[0].amount) : null;
    }

    async function fetchMarket() {
        if (!holdings.length) return;
        await loadCapital();
        const ids = holdings.map(h => h.coin_id).join(',');
        const [prices, rates, feeling] = await Promise.allSettled([
            getJson(`${GECKO}/coins/markets?vs_currency=usd&ids=${encodeURIComponent(ids)}&per_page=250&sparkline=true&price_change_percentage=24h,7d,30d`),
            getJson(`${GECKO}/exchange_rates`),
            getJson('https://api.alternative.me/fng/?limit=31')
        ]);
        if (prices.status === 'fulfilled') {
            market = Object.fromEntries(prices.value.map(m => [m.id, m]));
            updatedAt = Date.now();
            setStatus('');
        } else {
            setStatus('Chưa lấy được giá mới từ CoinGecko (có thể do gọi quá nhiều lần). Đang dùng giá đã lưu, thử lại sau 1 phút.');
        }
        if (rates.status === 'fulfilled') rate = rates.value.rates.vnd.value / rates.value.rates.usd.value;
        if (feeling.status === 'fulfilled') mood = feeling.value.data.map(d => Number(d.value));
        try {
            localStorage.setItem(CACHE, JSON.stringify({ market, rate, mood, updatedAt }));
        } catch (error) { /* không lưu được bộ nhớ tạm cũng không sao */ }
        render();
    }

    // ----- Thêm / sửa / xoá coin -----
    function openForm(coin) {
        editingId = coin?.id ?? null;
        form.reset();
        form.hidden = false;
        $('cryptoFormTitle').textContent = coin ? `Sửa ${coin.symbol}` : 'Thêm coin';
        $('cryptoSearchWrap').hidden = Boolean(coin);
        $('cryptoPickWrap').hidden = true;
        $('cryptoPick').replaceChildren();
        if (coin) {
            $('cryptoQuantity').value = coin.quantity;
            $('cryptoCost').value = coin.avg_cost ?? '';
            $('cryptoQuantity').focus();
        } else {
            $('cryptoSearch').focus();
        }
    }

    async function search() {
        const query = $('cryptoSearch').value.trim();
        if (!query) return;
        try {
            const found = (await getJson(`${GECKO}/search?query=${encodeURIComponent(query)}`)).coins;
            const exact = c => (c.symbol.toLowerCase() === query.toLowerCase() ? 0 : 1);
            const list = found.sort((a, b) => exact(a) - exact(b) || (a.market_cap_rank ?? 1e9) - (b.market_cap_rank ?? 1e9)).slice(0, 8);
            $('cryptoPick').replaceChildren(...list.map(c => {
                const option = el('option', `${c.symbol} · ${c.name}`);
                option.value = c.id;
                option.dataset.symbol = c.symbol.toUpperCase();
                option.dataset.name = c.name;
                return option;
            }));
            $('cryptoPickWrap').hidden = !list.length;
            setStatus(list.length ? '' : 'Không tìm thấy coin.');
        } catch (error) {
            setStatus('Chưa tìm được (CoinGecko đang giới hạn lượt gọi). Thử lại sau 1 phút.');
        }
    }

    async function save(event) {
        event.preventDefault();
        const quantity = Number($('cryptoQuantity').value);
        const cost = $('cryptoCost').value === '' ? null : Number($('cryptoCost').value);
        if (!(quantity > 0) || (cost !== null && !(cost > 0))) {
            setStatus('Số lượng và giá mua phải lớn hơn 0.');
            return;
        }

        let id = editingId;
        let coin = null;
        if (id === null) {
            const option = $('cryptoPick').selectedOptions[0];
            if (!option || $('cryptoPickWrap').hidden) {
                setStatus('Hãy bấm "Tìm" và chọn coin trước.');
                return;
            }
            coin = { coin_id: option.value, symbol: option.dataset.symbol, name: option.dataset.name };
            const existing = holdings.find(h => h.coin_id === coin.coin_id);
            if (existing) {
                if (!confirm(`${coin.symbol} đã có trong danh mục. Ghi đè số lượng và giá mua?`)) return;
                id = existing.id;
            }
        }

        const { error } = id === null
            ? await supabaseClient.from('crypto_nam_giu').insert([{ ...coin, quantity, avg_cost: cost, user_id: userId }])
            : await supabaseClient.from('crypto_nam_giu').update({ quantity, avg_cost: cost }).eq('id', id).eq('user_id', userId);
        if (error) {
            setStatus(describeError(error));
            return;
        }
        form.hidden = true;
        setStatus('');
        await load();
    }

    async function remove(coin) {
        if (!confirm(`Xoá ${coin.symbol} khỏi danh mục?`)) return;
        const { error } = await supabaseClient.from('crypto_nam_giu').delete().eq('id', coin.id).eq('user_id', userId);
        if (error) {
            setStatus(describeError(error));
            return;
        }
        await load();
    }

    // ----- Tỷ trọng chuẩn -----
    function openTargets() {
        const box = $('cryptoTargetForm');
        box.hidden = !box.hidden;
        if (box.hidden) return;
        $('cryptoTargetInputs').replaceChildren(...GROUPS.map(([id, label]) => {
            const col = el('div', undefined, 'col-6 col-md-3');
            const name = el('label', label + ' (%)', 'form-label');
            const input = el('input', undefined, 'form-control');
            Object.assign(input, { type: 'number', step: '0.1', min: '0', max: '100', value: targets[id], id: 'cryptoTarget_' + id });
            name.htmlFor = input.id;
            col.append(name, input);
            return col;
        }));
    }

    async function saveTargets(event) {
        event.preventDefault();
        const next = Object.fromEntries(GROUPS.map(([id]) => [id, Number($('cryptoTarget_' + id).value)]));
        const sum = Object.values(next).reduce((a, b) => a + b, 0);
        if (Math.abs(sum - 100) > 0.05) {
            setStatus(`Tổng tỷ trọng phải bằng 100% (đang là ${sum.toFixed(1)}%).`);
            return;
        }
        const { error } = await supabaseClient.auth.updateUser({ data: { crypto_targets: next } });
        if (error) {
            setStatus('Không lưu được tỷ trọng: ' + error.message);
            return;
        }
        targets = next;
        $('cryptoTargetForm').hidden = true;
        setStatus('');
        render();
    }

    async function load() {
        const { data, error } = await supabaseClient.from('crypto_nam_giu').select('*').eq('user_id', userId);
        if (error) {
            setStatus(describeError(error));
            return;
        }
        holdings = data.map(h => ({ ...h, quantity: Number(h.quantity), avg_cost: h.avg_cost === null ? null : Number(h.avg_cost) }));
        const user = await supabaseClient.auth.getUser();
        const saved = user.data?.user?.user_metadata?.crypto_targets;
        if (saved) targets = { ...DEFAULT_TARGETS, ...saved };
        render();
        await fetchMarket();
    }

    $('addCoinBtn').addEventListener('click', () => openForm(null));
    $('cryptoRefreshBtn').addEventListener('click', fetchMarket);
    $('cryptoSearchBtn').addEventListener('click', search);
    $('cryptoSearch').addEventListener('keydown', event => {
        if (event.key === 'Enter') { event.preventDefault(); search(); }
    });
    $('cryptoCancelBtn').addEventListener('click', () => { form.hidden = true; });
    form.addEventListener('submit', save);
    $('cryptoTargetBtn').addEventListener('click', openTargets);
    $('cryptoTargetForm').addEventListener('submit', saveTargets);
    $('cryptoForecastBtn').addEventListener('click', toggleForecast);
    $('cryptoPresets').addEventListener('click', applyPreset);
    $('cryptoDrop').addEventListener('input', () => renderStress(summarize()));
    setInterval(() => { if (!document.hidden) fetchMarket(); }, 5 * 60 * 1000);

    load();
    return { render };
};
