// Nút Ẩn/Hiện cho từng khung. Trạng thái được nhớ trên trình duyệt này.
document.addEventListener('DOMContentLoaded', () => {
    const KEY = 'collapsedSections';
    let collapsed = [];
    try {
        collapsed = JSON.parse(localStorage.getItem(KEY)) || [];
    } catch (e) { /* không đọc được thì mở tất cả */ }

    const toggles = new Map();

    document.querySelectorAll('.app-main .card').forEach(card => {
        const header = card.querySelector(':scope > .card-header');
        // Khung "Thêm dữ liệu mới" đã có nút riêng
        if (!header || header.querySelector('#toggleFormBtn')) return;

        const name = header.querySelector('.card-title').textContent.replace(/\s+/g, ' ').trim();
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-sm section-toggle';
        header.classList.add('has-toggle');
        header.appendChild(button);

        const apply = hide => {
            card.classList.toggle('is-collapsed', hide);
            button.textContent = hide ? 'Hiện' : 'Ẩn';
            button.setAttribute('aria-expanded', String(!hide));
            button.setAttribute('aria-label', `${button.textContent} khung ${name}`);
        };
        const set = hide => {
            apply(hide);
            // Biểu đồ vẽ lúc khung đang ẩn có kích thước 0, phải đo lại khi mở
            if (!hide && window.Chart) {
                Object.values(Chart.instances)
                    .filter(chart => card.contains(chart.canvas))
                    .forEach(chart => {
                        chart.stop(); // đang chạy hiệu ứng thì lệnh đo lại bị hoãn
                        chart.resize();
                    });
            }
            collapsed = collapsed.filter(n => n !== name);
            if (hide) collapsed.push(name);
            try {
                localStorage.setItem(KEY, JSON.stringify(collapsed));
            } catch (e) { /* trình duyệt chặn lưu trữ */ }
        };

        apply(collapsed.includes(name));
        button.addEventListener('click', () => set(!card.classList.contains('is-collapsed')));
        toggles.set(card, set);
    });

    // Bấm liên kết trên đầu trang (Sổ tiết kiệm, ETF) thì mở khung đó ra
    document.querySelectorAll('.header-actions a[href^="#"]').forEach(link => {
        link.addEventListener('click', () => {
            const card = document.querySelector(link.getAttribute('href') + ' .card');
            if (card?.classList.contains('is-collapsed')) toggles.get(card)(false);
        });
    });
});
