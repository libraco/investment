// Chọn giao diện. Lựa chọn được lưu trên trình duyệt này và là mặc định cho các lần mở sau.
(() => {
    const sheets = { classic: 'styles.css?v=3.2', modern: 'modern.css?v=1.2' };
    let theme = 'classic';
    try {
        if (localStorage.getItem('theme') === 'modern') theme = 'modern';
    } catch (e) { /* trình duyệt chặn lưu trữ thì dùng giao diện cổ điển */ }

    document.documentElement.dataset.theme = theme;
    // Chạy ngay trong <head> để trang không nháy sang giao diện khác
    document.getElementById('themeStyle').href = sheets[theme];

    document.addEventListener('DOMContentLoaded', () => {
        const select = document.getElementById('themeSelect');
        select.value = theme;
        select.addEventListener('change', () => {
            try {
                localStorage.setItem('theme', select.value);
            } catch (e) {
                alert('Trình duyệt đang chặn lưu trữ nên không đổi được giao diện.');
                return;
            }
            location.reload(); // tải lại để biểu đồ vẽ đúng màu
        });
    });
})();
