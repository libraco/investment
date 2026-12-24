// Theo dõi chứng chỉ quỹ mở (bảng `quy_giaodich`). Lệnh bán trừ vào lệnh mua cũ nhất trước (FIFO).
window.initFund = function ({ supabaseClient, userId, formatCurrency }) {
    const $ = id => document.getElementById(id);
    const form = $('fundForm');
    let trades = [];
    let navs = {};     // { MÃ: { nav, date } } nhập tay, dùng khi không lấy được tự động
    const live = {};   // { MÃ: { nav, date } } lấy từ Fmarket
    let editingId = null;

    const showDate = date => date.split('-').reverse().join('/');
    const money = value => formatCurrency(Math.round(value));
    const signed = value => (Math.round(value) < 0 ? '(- ' + money(-value) + ')' : money(value));
    const trendOf = value => (Math.round(value) > 0 ? 'gain' : Math.round(value) < 0 ? 'loss' : 'flat');
    const percent = (profit, base) =>
        base > 0 ? (profit > 0 ? '+' : '') + (profit / base * 100).toFixed(2) + '%' : '—';
    // Số CCQ và NAV có 2 chữ số lẻ; bị che khi ẩn số tiền
    const decimal = value => formatCurrency(0) === '•••' ? '•••'
        : new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    // Tính số lượng theo phần trăm CCQ (số nguyên) để không bị sai số thập phân
    const toCents = units => Math.round(units * 100);

    // Trả về null nếu bán nhiều hơn số đang giữ
    function compute(list) {
        const sorted = [...list].sort((a, b) =>
            a.trade_date.localeCompare(b.trade_date) || (a.id ?? Infinity) - (b.id ?? Infinity));
        const funds = {};
        const rows = [];
        for (const t of sorted) {
            const f = funds[t.fund] ??= { lots: [], realized: 0, soldCost: 0, lastNav: 0 };
            f.lastNav = t.nav;
            // Lệnh bán đã ghi sẵn vốn (nhập từ sao kê): tự khép kín, không trừ vào số đang giữ
            if (t.side === 'sell' && t.cost > 0) {
                f.realized += t.amount - t.cost;
                f.soldCost += t.cost;
                rows.push({ ...t, soldCost: t.cost, profit: t.amount - t.cost });
                continue;
            }
            if (t.side === 'buy') {
                const row = { ...t, left: toCents(t.units), costLeft: t.amount };
                f.lots.push(row);
                rows.push(row);
                continue;
            }
            let need = toCents(t.units);
            let cost = 0;
            for (const lot of f.lots) {
                if (!need || !lot.left) continue;
                const take = Math.min(need, lot.left);
                const part = lot.costLeft * take / lot.left;
                lot.left -= take;
                lot.costLeft -= part;
                cost += part;
                need -= take;
            }
            if (need) return null;
            f.realized += t.amount - cost;
            f.soldCost += cost;
            rows.push({ ...t, soldCost: cost, profit: t.amount - cost });
        }
        return { rows: rows.reverse(), funds };
    }

    function setStatus(message) {
        $('fundStatus').textContent = message;
    }

    function describeError(error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
            return 'Chưa có bảng lưu chứng chỉ quỹ. Hãy chạy file nhap-quy-DCDS.sql trong Supabase (SQL Editor), rồi tải lại trang.';
        }
        return 'Lỗi chứng chỉ quỹ: ' + error.message;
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

    const navOf = (fund, data) => live[fund]?.nav || navs[fund]?.nav || data.lastNav;

    function render() {
        const { rows, funds } = compute(trades) ?? { rows: [], funds: {} };
        const summary = $('fundSummary');
        summary.textContent = '';
        const total = { cost: 0, value: 0, realized: 0, soldCost: 0 };

        for (const [fund, f] of Object.entries(funds)) {
            const units = f.lots.reduce((sum, lot) => sum + lot.left, 0) / 100;
            const cost = f.lots.reduce((sum, lot) => sum + lot.costLeft, 0);
            const nav = navOf(fund, f);
            const value = units * nav;
            total.cost += cost;
            total.value += value;
            total.realized += f.realized;
            total.soldCost += f.soldCost;

            const row = document.createElement('tr');
            cell(row, fund);
            cell(row, decimal(units), 'num');
            cell(row, units ? decimal(cost / units) : '—', 'num');
            cell(row, money(cost), 'num');
            const navCell = cell(row, decimal(nav), 'num');
            const note = document.createElement('small');
            note.className = 'etf-price-note';
            note.textContent = live[fund] ? `Fmarket, ${showDate(live[fund].date)}`
                : navs[fund] ? 'nhập ' + showDate(navs[fund].date) : 'NAV giao dịch cuối';
            navCell.append(note);
            if (!live[fund]) navCell.append(actionButton('Cập nhật NAV', '', () => updateNav(fund)));
            cell(row, money(value), 'num');
            cell(row, signed(value - cost), 'num', trendOf(value - cost));
            cell(row, percent(value - cost, cost), 'num', trendOf(value - cost));
            cell(row, signed(f.realized), 'num', trendOf(f.realized));
            cell(row, percent(f.realized, f.soldCost), 'num', trendOf(f.realized));
            summary.appendChild(row);
        }

        const open = total.value - total.cost;
        $('fundTotalCost').textContent = money(total.cost);
        $('fundTotalValue').textContent = money(total.value);
        const totals = [
            ['fundTotalOpen', signed(open), open],
            ['fundTotalOpenPct', percent(open, total.cost), open],
            ['fundTotalRealized', signed(total.realized), total.realized],
            ['fundTotalRealizedPct', percent(total.realized, total.soldCost), total.realized]
        ];
        for (const [id, text, value] of totals) {
            $(id).textContent = text;
            $(id).dataset.trend = trendOf(value);
        }

        const body = $('fundBody');
        const soldBody = $('fundSoldBody');
        body.textContent = '';
        soldBody.textContent = '';
        for (const t of rows) {
            const row = document.createElement('tr');
            cell(row, showDate(t.trade_date));
            cell(row, t.fund);
            cell(row, decimal(t.units), 'num');

            if (t.side === 'buy') {
                // Lãi lỗ tạm tính của phần còn giữ
                const value = t.left / 100 * navOf(t.fund, funds[t.fund]);
                const profit = value - t.costLeft;
                const closed = !t.left;
                cell(row, money(t.amount), 'num');
                cell(row, decimal(t.nav), 'num');
                cell(row, closed ? 'đã bán hết' : money(value), 'num');
                cell(row, closed ? '—' : signed(profit), 'num', closed ? '' : trendOf(profit));
                cell(row, closed ? '—' : percent(profit, t.costLeft), 'num', closed ? '' : trendOf(profit));
            } else {
                const value = t.units * t.nav;
                cell(row, money(t.soldCost), 'num');
                cell(row, decimal(t.buy_nav || t.soldCost / t.units), 'num');
                cell(row, money(value), 'num');
                cell(row, decimal(t.nav), 'num');
                cell(row, money(value - t.amount), 'num');
                cell(row, signed(t.profit), 'num', trendOf(t.profit));
                cell(row, percent(t.profit, t.soldCost), 'num', trendOf(t.profit));
            }

            const actions = cell(row, '', 'savings-actions');
            const original = trades.find(x => x.id === t.id);
            actions.append(
                actionButton('Sửa', '', () => openForm(original)),
                actionButton('Xoá', 'btn-danger', () => remove(original))
            );
            (t.side === 'buy' ? body : soldBody).appendChild(row);
        }
        $('fundSold').hidden = !soldBody.rows.length;
    }

    // Ngày chốt của NAV (khác với ngày Fmarket cập nhật bảng giá)
    async function navDateOf(productId, nav) {
        try {
            const day = date => date.toLocaleDateString('en-CA').replaceAll('-', '');
            const response = await fetch('https://api.fmarket.vn/res/product/get-nav-history', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ isAllData: 0, productId, fromDate: day(new Date(Date.now() - 30 * 864e5)), toDate: day(new Date()) }),
                signal: AbortSignal.timeout(8000)
            });
            const last = (await response.json()).data.at(-1);
            return last && Math.abs(last.nav - nav) < 0.005 ? last.navDate : null;
        } catch (error) {
            return null;
        }
    }

    // NAV mới nhất từ Fmarket. Chỉ gửi đi mã quỹ.
    async function fetchNavs() {
        const codes = [...new Set(trades.map(t => t.fund))].filter(c => /^[A-Z0-9-]{3,15}$/.test(c));
        await Promise.all(codes.map(async code => {
            try {
                const response = await fetch('https://api.fmarket.vn/res/products/filter', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ types: ['NEW_FUND', 'TRADING_FUND'], page: 1, pageSize: 20, searchField: code }),
                    signal: AbortSignal.timeout(8000)
                });
                const found = (await response.json()).data.rows.find(r => r.shortName === code);
                const updated = found?.productNavChange?.updateAt;
                if (found?.nav > 0) {
                    live[code] = {
                        nav: found.nav,
                        date: await navDateOf(found.id, found.nav)
                            || new Date(updated || Date.now()).toLocaleDateString('en-CA')
                    };
                }
            } catch (error) {
                console.warn('Không lấy được NAV', code, error);
            }
        }));
        render();
    }

    async function load() {
        const { data, error } = await supabaseClient.from('quy_giaodich').select('*').eq('user_id', userId);
        if (error) {
            setStatus(describeError(error));
            return;
        }
        trades = data.map(t => ({ ...t, units: Number(t.units), nav: Number(t.nav), amount: Number(t.amount),
            cost: Number(t.cost) || null, buy_nav: Number(t.buy_nav) || null }));
        const user = await supabaseClient.auth.getUser();
        navs = user.data?.user?.user_metadata?.fund_navs || {};
        setStatus(!trades.length ? 'Chưa có giao dịch quỹ nào.'
            : compute(trades) ? '' : 'Dữ liệu có lệnh bán nhiều hơn số đang giữ, hãy kiểm tra lại.');
        render();
        await fetchNavs();
    }

    async function updateNav(fund) {
        const answer = prompt(`NAV hiện tại của ${fund} (VND/CCQ), ví dụ 84754,49:`);
        if (answer === null) return;
        // Dấu phẩy là phần lẻ; dấu chấm ngăn hàng nghìn, trừ khi chỉ dùng làm phần lẻ (84754.49)
        let text = answer.replace(/\s/g, '');
        if (text.includes(',')) text = text.replace(/\./g, '').replace(',', '.');
        else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, '');
        const nav = Number(text);
        if (!(nav > 1000)) return setStatus('NAV không hợp lệ.');
        const next = { ...navs, [fund]: { nav, date: new Date().toLocaleDateString('en-CA') } };
        const { error } = await supabaseClient.auth.updateUser({ data: { fund_navs: next } });
        if (error) return setStatus('Chưa lưu được NAV: ' + error.message);
        navs = next;
        setStatus('');
        render();
    }

    // Số tiền = số CCQ × NAV, sửa được cho khớp sao kê (phí, thuế)
    function suggestAmount() {
        const value = Number($('fundUnits').value) * Number($('fundNav').value);
        const amount = $('fundSide').value === 'sell' ? value * 0.999 : value;
        if (!$('fundAmount').dataset.edited) $('fundAmount').value = amount ? Math.round(amount) : '';
    }

    function openForm(trade) {
        form.reset();
        editingId = trade ? trade.id : null;
        $('fundFormTitle').textContent = trade ? 'Sửa giao dịch quỹ' : 'Thêm giao dịch quỹ';
        $('fundAmount').dataset.edited = trade ? '1' : '';
        if (trade) {
            $('fundCode').value = trade.fund;
            $('fundDate').value = trade.trade_date;
            $('fundSide').value = trade.side;
            $('fundUnits').value = trade.units;
            $('fundNav').value = trade.nav;
            $('fundAmount').value = trade.amount;
        }
        form.hidden = false;
        $('fundDate').focus();
    }

    async function remove(trade) {
        if (!confirm(`Xoá giao dịch ${trade.fund} ngày ${showDate(trade.trade_date)}?`)) return;
        if (!compute(trades.filter(t => t.id !== trade.id))) {
            return setStatus('Không xoá được: còn lệnh bán cần số CCQ của giao dịch này.');
        }
        const { error } = await supabaseClient.from('quy_giaodich').delete().eq('id', trade.id).eq('user_id', userId);
        if (error) return setStatus(describeError(error));
        if (editingId === trade.id) form.hidden = true;
        await load();
    }

    $('addFundBtn').addEventListener('click', () => openForm(null));
    $('cancelFundBtn').addEventListener('click', () => { form.hidden = true; });
    for (const id of ['fundUnits', 'fundNav', 'fundSide']) $(id).addEventListener('input', suggestAmount);
    $('fundAmount').addEventListener('input', () => { $('fundAmount').dataset.edited = '1'; });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const trade = {
            user_id: userId,
            fund: $('fundCode').value.trim().toUpperCase(),
            trade_date: $('fundDate').value,
            side: $('fundSide').value,
            units: Number($('fundUnits').value),
            nav: Number($('fundNav').value),
            amount: Number($('fundAmount').value)
        };
        if (!trade.fund) return setStatus('Hãy nhập mã quỹ.');
        const original = trades.find(t => t.id === editingId);
        const next = [...trades.filter(t => t.id !== editingId), { ...original, ...trade, id: editingId ?? undefined }];
        if (!compute(next)) return setStatus('Không lưu được: số bán lớn hơn số đang giữ tại ngày đó.');

        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true;
        const table = supabaseClient.from('quy_giaodich');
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
