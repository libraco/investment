// Quản lý sổ tiết kiệm (bảng `tietkiem`, xem tietkiem.sql)
window.initSavings = function ({ supabaseClient, userId, formatCurrency }) {
    const $ = id => document.getElementById(id);
    const form = $('savingsForm');
    let books = [];
    let editingId = null;

    const DAY = 86400000;
    const toUtc = date => Date.parse(date + 'T00:00:00Z');
    const todayUtc = () => {
        const now = new Date();
        return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    };
    const showDate = date => date.split('-').reverse().join('/');

    // Lãi đơn theo số ngày thực gửi: gốc × lãi suất/năm × ngày / 365
    const interestOf = book =>
        Math.round(book.principal * book.rate / 100 * (toUtc(book.end_date) - toUtc(book.start_date)) / DAY / 365);

    function setStatus(message) {
        $('savingsStatus').textContent = message;
    }

    function describeError(error) {
        if (error.code === 'PGRST205' || error.code === '42P01') {
            return 'Chưa có bảng lưu sổ tiết kiệm. Hãy chạy file tietkiem.sql trong Supabase (SQL Editor), rồi tải lại trang.';
        }
        return 'Lỗi sổ tiết kiệm: ' + error.message;
    }

    function cell(row, text, className) {
        const td = document.createElement('td');
        td.textContent = text;
        if (className) td.className = className;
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
        const body = $('savingsBody');
        body.textContent = '';
        let principal = 0;
        let interest = 0;

        for (const book of books) {
            const profit = interestOf(book);
            const daysLeft = Math.max(0, Math.round((toUtc(book.end_date) - todayUtc()) / DAY));
            principal += book.principal;
            interest += profit;

            const row = document.createElement('tr');
            cell(row, book.bank);
            cell(row, formatCurrency(book.principal), 'num');
            cell(row, book.rate.toFixed(2) + '%', 'num');
            cell(row, showDate(book.start_date));
            cell(row, showDate(book.end_date));
            cell(row, daysLeft + ' ngày', daysLeft === 0 ? 'savings-due' : daysLeft <= 30 ? 'savings-soon' : '');
            cell(row, formatCurrency(profit), 'num');
            cell(row, formatCurrency(book.principal + profit), 'num');
            const actions = cell(row, '', 'savings-actions');
            actions.append(
                actionButton('Sửa', '', () => openForm(book)),
                actionButton('Xoá', 'btn-danger', () => remove(book))
            );
            body.appendChild(row);
        }

        $('savingsPrincipal').textContent = formatCurrency(principal);
        $('savingsInterest').textContent = formatCurrency(interest);
        $('savingsTotal').textContent = formatCurrency(principal + interest);
    }

    async function load() {
        const { data, error } = await supabaseClient.from('tietkiem').select('*').eq('user_id', userId);
        if (error) {
            setStatus(describeError(error));
            return;
        }
        books = data.map(b => ({ ...b, principal: Number(b.principal), rate: Number(b.rate) }))
            .sort((a, b) => a.bank.localeCompare(b.bank, 'vi', { numeric: true }) || a.end_date.localeCompare(b.end_date));
        setStatus(books.length ? '' : 'Chưa có sổ tiết kiệm nào. Bấm "Thêm sổ" để bắt đầu.');
        render();
    }

    function openForm(book) {
        form.reset();
        editingId = book ? book.id : null;
        $('savingsFormTitle').textContent = book ? `Sửa sổ ${book.bank}` : 'Thêm sổ mới';
        if (book) {
            $('bookBank').value = book.bank;
            $('bookPrincipal').value = book.principal;
            $('bookRate').value = book.rate;
            $('bookStart').value = book.start_date;
            $('bookEnd').value = book.end_date;
        }
        form.hidden = false;
        $('bookBank').focus();
    }

    async function remove(book) {
        if (!confirm(`Xoá sổ ${book.bank}, gửi ngày ${showDate(book.start_date)}?`)) return;
        const { error } = await supabaseClient.from('tietkiem').delete().eq('id', book.id).eq('user_id', userId);
        if (error) {
            setStatus(describeError(error));
            return;
        }
        if (editingId === book.id) form.hidden = true;
        await load();
    }

    // Chọn kỳ hạn thì tự tính ngày đến hạn
    function applyTerm() {
        const months = Number($('bookTerm').value);
        const start = $('bookStart').value;
        if (!months || !start) return;
        const [year, month, day] = start.split('-').map(Number);
        const lastDay = new Date(Date.UTC(year, month - 1 + months + 1, 0)).getUTCDate();
        $('bookEnd').value = new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))).toISOString().slice(0, 10);
    }

    $('bookTerm').addEventListener('change', applyTerm);
    $('bookStart').addEventListener('change', applyTerm);
    $('addBookBtn').addEventListener('click', () => openForm(null));
    $('cancelBookBtn').addEventListener('click', () => { form.hidden = true; });

    form.addEventListener('submit', async e => {
        e.preventDefault();
        const book = {
            user_id: userId,
            bank: $('bookBank').value.trim(),
            principal: Number($('bookPrincipal').value),
            rate: Number($('bookRate').value),
            start_date: $('bookStart').value,
            end_date: $('bookEnd').value
        };
        if (!book.bank) return setStatus('Hãy nhập tên ngân hàng hoặc tên sổ.');
        if (book.end_date <= book.start_date) return setStatus('Ngày đến hạn phải sau ngày gửi.');

        const submit = form.querySelector('[type="submit"]');
        submit.disabled = true; // tránh bấm hai lần tạo hai sổ
        const table = supabaseClient.from('tietkiem');
        const { error } = editingId
            ? await table.update(book).eq('id', editingId).eq('user_id', userId)
            : await table.insert([book]);
        submit.disabled = false;

        if (error) return setStatus(describeError(error));
        form.hidden = true;
        await load();
    });

    load();
    return { render };
};
