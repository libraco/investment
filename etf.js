// Theo dõi mua bán ETF (bảng `etf_giaodich`, xem etf.sql)
window.initEtf = function ({ supabaseClient, userId, formatCurrency }) {
    const $ = id => document.getElementById(id);
    const form = $('etfForm');
    let trades = [];
    let prices = {};      // { MÃ: { price, date } } - giá thị trường do bạn nhập
    let editingId = null;
    const market = {};    // { MÃ: { price, date } } - giá thị trường lấy tự động

    const showDate = date => date.split('-').reverse().join('/');
    const money = value => formatCurrency(Math.round(value));
    const signed = value => (Math.round(value) < 0 ? '(- ' + money(-value) + ')' : money(value));
    const trendOf = value => (Math.round(value) > 0 ? 'gain' : Math.round(value) < 0 ? 'loss' : 'flat');
    const percent = (profit, base) =>
        base > 0 ? (profit > 0 ? '+' : '') + (profit / base * 100).toFixed(2) + '%' : '—';

    // Giá vốn bình quân gia quyền (đã gồm phí). Bán không đổi giá vốn bình quân.
    // Trả về null nếu có lệnh bán nhiều hơn số đang giữ.
    function compute(list) {
        const sorted = [...list].sort((a, b) =>
            a.trade_date.localeCompare(b.trade_date) || (a.id ?? Infinity) - (b.id ?? Infinity));
        const holdings = {};
        const rows = [];
        for (const t of sorted) {
            const h = holdings[t.ticker] ??= { quantity: 0, cost: 0, realized: 0, soldCost: 0, lastPrice: 0 };
            const value = t.quantity * t.price;
            let profit = 0;
            let sold = 0;
            let average;
            if (t.side === 'buy') {
                h.quantity += t.quantity;
                h.cost += value + t.fee + t.tax;
                average = h.cost / h.quantity;
            } else {
                if (t.quantity > h.quantity) return null;
                average = h.cost / h.quantity;
                sold = average * t.quantity;
                profit = value - t.fee - t.tax - sold;
                h.quantity -= t.quantity;
                h.cost -= sold;
                h.realized += profit;
                h.soldCost += sold;
            }
            h.lastPrice = t.price;
            rows.push({ ...t, value, average, profit, sold });
        }
        return { rows: rows.reverse(), holdings };
    }

    function setStatus(message) {
        $('etfStatus').textContent = message;
    }

    function describeError(error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
            return 'Chưa có bảng lưu giao dịch ETF. Hãy chạy file etf.sql trong Supabase (SQL Editor), rồi tải lại trang.';
        }
        return 'Lỗi giao dịch ETF: ' + error.message;
    }

    function cell(row, text, className, trend) {
        const td = document.createElement('td');
        td.textContent = text;
        if (className) td.className = className;
        if (trend) td.dataset.trend = trend;
        row.appendChild(td);
        return td;
    }

    function actionButton(label, className, onClick) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm ' + className;
        button.textContent = label;
        button.addEventListener('click', onClick);
        return button;
    }

    function render() {
        const { rows, holdings } = compute(trades) ?? { rows: [], holdings: {} };

        // ----- Danh mục đang nắm giữ -----
        const summary = $('etfSummary');
        summary.textContent = '';
        const total = { cost: 0, market: 0, realized: 0, soldCost: 0 };
        for (const [ticker, h] of Object.entries(holdings)) {
            // Giá lưu lệch hơn 50% mà chưa được xác nhận thì coi là gõ nhầm, không dùng để tính
            const entry = prices[ticker];
            const wrong = entry && !entry.confirmed && h.lastPrice && Math.abs(entry.price / h.lastPrice - 1) > 0.5;
            const saved = wrong ? null : entry;
            const live = market[ticker];
            const price = live?.price || saved?.price || h.lastPrice;
            const worth = price * h.quantity;
            const open = worth - h.cost;
            total.cost += h.cost;
            total.market += worth;
            total.realized += h.realized;
            total.soldCost += h.soldCost;

            const row = document.createElement('tr');
            cell(row, ticker);
            cell(row, formatCurrency(h.quantity), 'num');
            cell(row, h.quantity ? money(h.cost / h.quantity) : '—', 'num');
            cell(row, money(h.cost), 'num');
            const priceCell = cell(row, money(price), 'num');
            const note = document.createElement('small');
            note.className = 'etf-price-note';
            note.textContent = live ? `VNDirect, ${showDate(live.date)}`
                : saved ? 'nhập ' + showDate(saved.date)
                : wrong ? `giá đã nhập ${money(entry.price)} có vẻ sai, tạm dùng giá giao dịch cuối` : 'giá giao dịch cuối';
            priceCell.append(note);
            // Chỉ cần nhập tay khi không lấy được giá tự động
            if (!live) priceCell.append(actionButton('Cập nhật giá', '', () => updatePrice(ticker, price)));
            cell(row, money(worth), 'num');
            cell(row, signed(open), 'num', trendOf(open));
            cell(row, percent(open, h.cost), 'num', trendOf(open));
            cell(row, signed(h.realized), 'num', trendOf(h.realized));
            cell(row, percent(h.realized, h.soldCost), 'num', trendOf(h.realized));
            summary.appendChild(row);
        }
        const open = total.market - total.cost;
        $('etfTotalCost').textContent = money(total.cost);
        $('etfTotalMarket').textContent = money(total.market);
        const totals = [
            ['etfTotalOpen', signed(open), open],
            ['etfTotalOpenPct', percent(open, total.cost), open],
            ['etfTotalRealized', signed(total.realized), total.realized],
            ['etfTotalRealizedPct', percent(total.realized, total.soldCost), total.realized]
        ];
        for (const [id, text, value] of totals) {
            $(id).textContent = text;
            $(id).dataset.trend = trendOf(value);
        }

        // ----- Lịch sử giao dịch -----
        const body = $('etfBody');
        body.textContent = '';
        for (const t of rows) {
            const row = document.createElement('tr');
            cell(row, t.ticker);
            cell(row, showDate(t.trade_date));
            cell(row, t.side === 'buy' ? 'Mua' : 'Bán');
            cell(row, formatCurrency(t.quantity), 'num');
            cell(row, money(t.price), 'num');
            cell(row, money(t.value), 'num');
            cell(row, money(t.fee), 'num');
            cell(row, money(t.tax), 'num');
            cell(row, money(t.average), 'num');
            const isSell = t.side === 'sell';
            cell(row, isSell ? signed(t.profit) : '—', 'num', isSell ? trendOf(t.profit) : '');
            cell(row, isSell ? percent(t.profit, t.sold) : '—', 'num', isSell ? trendOf(t.profit) : '');
            const actions = cell(row, '', 'savings-actions');
            const original = trades.find(x => x.id === t.id);
            actions.append(
                actionButton('Sửa', '', () => openForm(original)),
                actionButton('Xoá', 'btn-danger', () => remove(original))
            );
            body.appendChild(row);
        }
    }

    // Giá khớp/đóng cửa mới nhất từ VNDirect (đơn vị nghìn đồng). Chỉ gửi đi mã ETF.
    async function fetchMarketPrices() {
        const tickers = [...new Set(trades.map(t => t.ticker))].filter(t => /^[A-Z0-9]{3,12}$/.test(t));
        await Promise.all(tickers.map(async ticker => {
            try {
                const now = Math.floor(Date.now() / 1000);
                const url = 'https://dchart-api.vndirect.com.vn/dchart/history'
                    + `?resolution=D&symbol=${ticker}&from=${now - 30 * 86400}&to=${now}`;
                const data = await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json();
                const price = Math.round(data.c.at(-1) * 1000);
                if (price > 0) market[ticker] = { price, date: new Date(data.t.at(-1) * 1000).toISOString().slice(0, 10) };
            } catch (error) {
                console.warn('Không lấy được giá', ticker, error); // dùng giá nhập tay hoặc giá giao dịch cuối
            }
        }));
        render();
    }

    async function load() {
        const { data, error } = await supabaseClient.from('etf_giaodich').select('*').eq('user_id', userId);
        if (error) {
            setStatus(describeError(error));
            return;
        }
        trades = data.map(t => ({ ...t, quantity: Number(t.quantity), price: Number(t.price), fee: Number(t.fee), tax: Number(t.tax) }));
        const user = await supabaseClient.auth.getUser();
        prices = user.data?.user?.user_metadata?.etf_prices || {};
        setStatus(!trades.length ? 'Chưa có giao dịch nào. Bấm "Thêm giao dịch" hoặc "Dán từ Excel".'
            : compute(trades) ? '' : 'Dữ liệu có lệnh bán nhiều hơn số đang giữ, hãy kiểm tra lại.');
        render();
        await fetchMarketPrices();
    }

    // Nhận cả giá theo đồng (30.240) lẫn theo bảng điện, đơn vị nghìn đồng (30,24)
    function parsePrice(text) {
        const s = text.replace(/\s/g, '');
        let value = NaN;
        if (/^\d+$/.test(s) || /^\d{1,3}([.,]\d{3})+$/.test(s)) value = Number(s.replace(/[.,]/g, ''));
        else if (/^\d{1,3}[.,]\d{1,2}$/.test(s)) value = Number(s.replace(',', '.'));
        return Math.round(value < 1000 ? value * 1000 : value);
    }

    async function updatePrice(ticker, current) {
        const answer = prompt(`Giá thị trường hiện tại của ${ticker} (VND/chứng chỉ quỹ):`, Math.round(current));
        if (answer === null) return;
        const price = parsePrice(answer);
        if (!(price > 0)) return setStatus('Giá không hợp lệ.');
        // Chặn gõ nhầm: hỏi lại nếu lệch hơn 30% so với giá giao dịch gần nhất
        const last = compute(trades).holdings[ticker].lastPrice;
        const unusual = Math.abs(price / last - 1) > 0.3;
        if (unusual && !confirm(
            `Giá ${money(price)} lệch hơn 30% so với giá giao dịch gần nhất ${money(last)}. Vẫn lưu?`)) return;
        const now = new Date();
        const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
        const next = { ...prices, [ticker]: { price, date, confirmed: unusual } };
        const { error } = await supabaseClient.auth.updateUser({ data: { etf_prices: next } });
        if (error) return setStatus('Chưa lưu được giá: ' + error.message);
        prices = next;
        setStatus('');
        render();
    }

    // Phí 0,03% và thuế bán 0,1% chỉ là gợi ý, sửa được theo sao kê
    function suggestCharges() {
        const value = Number($('etfQuantity').value) * Number($('etfPrice').value);
        if (!$('etfFee').dataset.edited) $('etfFee').value = Math.round(value * 0.0003);
        if (!$('etfTax').dataset.edited) $('etfTax').value = $('etfSide').value === 'sell' ? Math.round(value * 0.001) : 0;
    }

    function openForm(trade) {
        form.reset();
        $('etfImport').hidden = true;
        editingId = trade ? trade.id : null;
        $('etfFormTitle').textContent = trade ? 'Sửa giao dịch' : 'Thêm giao dịch';
        for (const id of ['etfFee', 'etfTax']) $(id).dataset.edited = trade ? '1' : '';
        if (trade) {
            $('etfTicker').value = trade.ticker;
            $('etfDate').value = trade.trade_date;
            $('etfSide').value = trade.side;
            $('etfQuantity').value = trade.quantity;
            $('etfPrice').value = trade.price;
            $('etfFee').value = trade.fee;
            $('etfTax').value = trade.tax;
        }
        form.hidden = false;
        $('etfTicker').focus();
    }

    async function remove(trade) {
        if (!confirm(`Xoá giao dịch ${trade.ticker} ngày ${showDate(trade.trade_date)}?`)) return;
        if (!compute(trades.filter(t => t.id !== trade.id))) {
            return setStatus('Không xoá được: còn lệnh bán cần số chứng chỉ quỹ của giao dịch này.');
        }
        const { error } = await supabaseClient.from('etf_giaodich').delete().eq('id', trade.id).eq('user_id', userId);
        if (error) return setStatus(describeError(error));
        if (editingId === trade.id) form.hidden = true;
        await load();
    }

    // Đọc các dòng chép từ bảng tính: Mã, Ngày, Mua/Bán, KL đặt, Giá khớp, Giá trị khớp, Phí, Thuế
    function parseRows(text) {
        const number = s => Number(String(s ?? '').replace(/[^\d]/g, ''));
        const parsed = [];
        const bad = [];
        text.split('\n').forEach((line, index) => {
            const c = line.split('\t').map(s => s.trim());
            const date = c[1]?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
            if (!date) return; // dòng trống hoặc tiêu đề
            const side = /^(mua|buy)$/i.test(c[2]) ? 'buy' : /^(bán|ban|sell)$/i.test(c[2].normalize('NFC')) ? 'sell' : null;
            const price = number(c[4]);
            const quantity = price ? number(c[5]) / price : 0; // khối lượng KHỚP = giá trị / giá
            if (!c[0] || !side || !Number.isInteger(quantity) || quantity <= 0) {
                bad.push(index + 1);
                return;
            }
            parsed.push({
                user_id: userId, ticker: c[0].toUpperCase(),
                trade_date: `${date[3]}-${date[2].padStart(2, '0')}-${date[1].padStart(2, '0')}`,
                side, quantity, price, fee: number(c[6]), tax: number(c[7])
            });
        });
        return { parsed, bad };
    }

    // Bỏ những dòng đã có (vẫn giữ các lệnh giống hệt nhau nếu bảng tính có nhiều hơn)
    function withoutExisting(parsed) {
        const key = t => [t.ticker, t.trade_date, t.side, t.quantity, t.price, t.fee, t.tax].join('|');
        const have = {};
        for (const t of trades) have[key(t)] = (have[key(t)] || 0) + 1;
        return parsed.filter(t => !(have[key(t)]-- > 0));
    }

    async function importRows() {
        const { parsed, bad } = parseRows($('etfPaste').value);
        if (bad.length) return setStatus(`Chưa nhập gì. Không đọc được dòng: ${bad.join(', ')}.`);
        if (!parsed.length) return setStatus('Không tìm thấy dòng giao dịch nào.');
        const fresh = withoutExisting(parsed);
        if (!fresh.length) return setStatus('Tất cả các dòng này đã có trong app.');
        // Bảng tính xếp mới → cũ nên đảo lại để lệnh cũ được ghi trước
        fresh.reverse().sort((a, b) => a.trade_date.localeCompare(b.trade_date));
        if (!compute([...trades, ...fresh])) return setStatus('Chưa nhập gì: có lệnh bán nhiều hơn số đang giữ.');
        if (!confirm(`Nhập ${fresh.length} giao dịch (bỏ qua ${parsed.length - fresh.length} dòng đã có)?`)) return;

        $('etfImportBtn').disabled = true;
        const { error } = await supabaseClient.from('etf_giaodich').insert(fresh);
        $('etfImportBtn').disabled = false;
        if (error) return setStatus(describeError(error));
        $('etfPaste').value = '';
        $('etfImport').hidden = true;
        await load();
    }

    $('addTradeBtn').addEventListener('click', () => openForm(null));
    $('cancelTradeBtn').addEventListener('click', () => { form.hidden = true; });
    $('pasteTradeBtn').addEventListener('click', () => { $('etfImport').hidden = !$('etfImport').hidden; form.hidden = true; });
    $('etfImportBtn').addEventListener('click', importRows);
    for (const id of ['etfQuantity', 'etfPrice', 'etfSide']) $(id).addEventListener('input', suggestCharges);
    for (const id of ['etfFee', 'etfTax']) $(id).addEventListener('input', () => { $(id).dataset.edited = '1'; });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const trade = {
            user_id: userId,
            ticker: $('etfTicker').value.trim().toUpperCase(),
            trade_date: $('etfDate').value,
            side: $('etfSide').value,
            quantity: Number($('etfQuantity').value),
            price: Number($('etfPrice').value),
            fee: Number($('etfFee').value) || 0,
            tax: Number($('etfTax').value) || 0
        };
        if (!trade.ticker) return setStatus('Hãy nhập mã ETF.');
        const next = [...trades.filter(t => t.id !== editingId), { ...trade, id: editingId ?? undefined }];
        if (!compute(next)) return setStatus('Không lưu được: số bán lớn hơn số đang giữ tại ngày đó.');

        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        const table = supabaseClient.from('etf_giaodich');
        const { error } = editingId
            ? await table.update(trade).eq('id', editingId).eq('user_id', userId)
            : await table.insert([trade]);
        submit.disabled = false;
        if (error) return setStatus(describeError(error));
        form.hidden = true;
        await load();
    });

    load();
    return { render };
};
