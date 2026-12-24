// ===== Giao diện đen trắng: hoạ tiết thay cho màu trên biểu đồ =====
// Giao diện hiện đại: mỗi hoạ tiết ứng với một màu cố định (thứ tự đã kiểm tra mù màu)
const isModern = document.documentElement.dataset.theme === 'modern';
const PALETTE = {
    // Tông phong thuỷ: xanh ngọc (Mộc), vàng kim (Thổ), xanh nước (Thuỷ); tránh đỏ vì gợi giảm giá
    solid: '#3a9ad9', blank: '#b88200', diagonal: '#5340b0', dots: '#6fae2e',
    gray: '#00805a', horizontal: '#e3a600', cross: '#2b5fb3'
};
const EDGE = isModern ? '#fff' : '#000';
const LINE = isModern ? '#00805a' : '#000';
const CHART_FONT = isModern ? 'system-ui, sans-serif' : '"Times New Roman", Times, serif';
const tone = (monoType, color) => (isModern ? color : monoFill(monoType));

function monoTile(type) {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d');
    if (isModern) {
        g.fillStyle = PALETTE[type];
        g.fillRect(0, 0, 8, 8);
        return c;
    }
    g.fillStyle = type === 'solid' ? '#000' : type === 'gray' ? '#999' : '#fff';
    g.fillRect(0, 0, 8, 8);
    g.strokeStyle = g.fillStyle = '#000';
    g.lineWidth = 1.5;
    const line = (x1, y1, x2, y2) => { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
    if (type === 'diagonal') { line(0, 8, 8, 0); line(-2, 2, 2, -2); line(6, 10, 10, 6); }
    if (type === 'horizontal') line(0, 4, 8, 4);
    if (type === 'vertical') line(4, 0, 4, 8);
    if (type === 'cross') { line(0, 4, 8, 4); line(4, 0, 4, 8); }
    if (type === 'dots') g.fillRect(2, 2, 3, 3);
    return c;
}

function monoFill(type) {
    if (isModern) return PALETTE[type];
    return document.createElement('canvas').getContext('2d').createPattern(monoTile(type), 'repeat');
}

if (window.Chart) {
    Chart.defaults.color = isModern ? '#666' : '#000';
    Chart.defaults.borderColor = isModern ? '#e7e7e7' : '#ccc';
    Chart.defaults.font.family = CHART_FONT;
    Chart.defaults.font.size = isModern ? 12 : 13;
    Object.assign(Chart.defaults.plugins.tooltip, {
        backgroundColor: '#fff', titleColor: '#000', bodyColor: '#000', footerColor: '#000',
        borderColor: isModern ? '#c2c2c2' : '#000', borderWidth: 1, cornerRadius: isModern ? 8 : 0
    });
}

// Initialize Supabase client
document.addEventListener('DOMContentLoaded', () => {
    const supabaseClient = supabase.createClient(
        window.APP_CONFIG.supabaseUrl,
        window.APP_CONFIG.supabaseAnonKey
    );

    // Check if user is authenticated
    checkAuth();

    // Authentication check function
    async function checkAuth() {
        const { data: { session } } = await supabaseClient.auth.getSession();

        if (!session) {
            // User is not logged in, redirect to login page
            window.location.href = 'login.html';
            return;
        }

        // If authenticated, continue with app initialization
        initializeApp(session.user.id);
    }

    // Initialize app after authentication check
    function initializeApp(userId) {
        // Lưu trữ dữ liệu gốc và đã xử lý
        let rawData = [];
        let processedData = [];
        let charts = {
            allocation: null,
            trend: null,
            growth: null,
            structure: null,
            variance: null,
            liquidity: null
        };

        // Sử dụng nút kiểm tra kết nối mới
        const testConnectionBtn = document.getElementById('testConnectionBtn');
        if (testConnectionBtn) {
            testConnectionBtn.addEventListener('click', testConnection);
        }

        // Connect the logout button in the header
        const headerLogoutBtn = document.getElementById('logoutBtn');
        if (headerLogoutBtn) {
            headerLogoutBtn.addEventListener('click', handleLogout);
        }

        // Thiết lập form thêm dữ liệu ngay từ đầu
        setupAddDataForm();

        // Thiết lập nút xuất Excel
        setupExportPdfButton();

        // Test database connection
        async function testConnection() {
            try {
                // Clear any existing messages
                const existingAlerts = document.querySelectorAll('.alert');
                existingAlerts.forEach(alert => alert.remove());

                // Show testing message
                const testingDiv = document.createElement('div');
                testingDiv.className = 'alert alert-info';
                testingDiv.innerHTML = '<i class="bi bi-hourglass-split"></i> Đang kiểm tra kết nối đến cơ sở dữ liệu...';
                testingDiv.id = 'connection-test-alert';
                document.querySelector('.container-fluid').insertBefore(testingDiv, document.querySelector('.row'));

                // Try to connect
                const canConnect = await checkSupabaseConnection();

                // Remove testing message
                document.getElementById('connection-test-alert').remove();

                if (canConnect) {
                    const successDiv = document.createElement('div');
                    successDiv.className = 'alert alert-success alert-dismissible fade show';
                    successDiv.innerHTML = `
                        <strong><i class="bi bi-check-circle"></i> Kết nối thành công</strong> đến cơ sở dữ liệu.
                        <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
                    `;
                    document.querySelector('.container-fluid').insertBefore(successDiv, document.querySelector('.row'));

                    // Try a simple test query
                    try {
                        const { data, error } = await supabaseClient
                            .from('taichinh')
                            .select('*')
                            .limit(1);

                        if (error) {
                            console.error('Test query error:', error);
                        } else if (data) {
                        }
                    } catch (testErr) {
                        console.error('Test query error:', testErr);
                    }
                } else {
                    const errorDiv = document.createElement('div');
                    errorDiv.className = 'alert alert-danger alert-dismissible fade show';
                    errorDiv.innerHTML = `
                        <strong><i class="bi bi-exclamation-triangle"></i> Kết nối thất bại</strong>. Không thể kết nối đến cơ sở dữ liệu.
                        <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
                    `;
                    document.querySelector('.container-fluid').insertBefore(errorDiv, document.querySelector('.row'));
                }
            } catch (error) {
                console.error('Test connection error:', error);
                showError('<i class="bi bi-bug"></i> Lỗi kiểm tra kết nối: ' + error.message);
            }
        }

        // Handle logout
        async function handleLogout() {
            try {
                const { error } = await supabaseClient.auth.signOut();
                if (error) {
                    console.error('Error signing out:', error);
                    showError('<i class="bi bi-exclamation-triangle"></i> Lỗi đăng xuất: ' + error.message);
                } else {
                    window.location.href = 'login.html';
                }
            } catch (error) {
                console.error('Error signing out:', error);
                showError('<i class="bi bi-exclamation-triangle"></i> Lỗi đăng xuất: ' + error.message);
            }
        }

        // Format currency
        let moneyHidden = readStore('hideMoney') === '1';
        let selectedItem = null; // kỳ đang hiển thị ở các ô tổng quan
        const DEFAULT_TARGETS = { cash: 3, savings: 18, bonds: 16, stocks: 12, capital: 32, gold: 10, insurance: 9 };
        let allocTargets = { ...DEFAULT_TARGETS };

        function readStore(key) {
            try { return localStorage.getItem(key); } catch (e) { return null; }
        }

        function writeStore(key, value) {
            try { localStorage.setItem(key, value); } catch (e) { /* trình duyệt chặn lưu trữ */ }
        }

        function formatCurrency(value) {
            if (moneyHidden) return '•••';
            if (value === null || value === undefined) return '0';
            return new Intl.NumberFormat('vi-VN').format(value);
        }

        // Format số rút gọn (B/M/K) cho trục biểu đồ
        function formatCompact(value) {
            if (moneyHidden) return '•••';
            if (value === null || value === undefined) return '0';
            const abs = Math.abs(value);
            if (abs >= 1_000_000_000) return (value / 1_000_000_000).toFixed(1).replace('.0', '') + 'B';
            if (abs >= 1_000_000) return (value / 1_000_000).toFixed(1).replace('.0', '') + 'M';
            if (abs >= 1_000) return (value / 1_000).toFixed(1).replace('.0', '') + 'K';
            return new Intl.NumberFormat('vi-VN').format(value);
        }

        // Show error message
        function showError(message) {
            const errorDiv = document.createElement('div');
            errorDiv.className = 'alert alert-danger alert-dismissible fade show';
            errorDiv.innerHTML = `
                ${message}
                <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
            `;
            document.querySelector('.container-fluid').insertBefore(errorDiv, document.querySelector('.row'));
        }

        // Check if we can reach Supabase server
        async function checkSupabaseConnection() {
            try {

                // Use a simple GET request instead of HEAD
                const response = await fetch(`${window.APP_CONFIG.supabaseUrl}/rest/v1/taichinh?limit=1`, {
                    method: 'GET',
                    headers: {
                        'apikey': window.APP_CONFIG.supabaseAnonKey,
                        'Authorization': `Bearer ${window.APP_CONFIG.supabaseAnonKey}`,
                        'Content-Type': 'application/json'
                    }
                });


                // Parse the response
                const responseData = await response.json();

                // If we get any response (even empty), we consider it a successful connection
                return true;
            } catch (error) {
                console.error('Connection check failed:', error);
                return false;
            }
        }

        // Update summary values
        // Tìm kỳ đầu tiên trong cùng năm với item (mốc tính lợi nhuận từ đầu năm), không phụ thuộc bộ lọc.
        // Nếu năm đó mới có một kỳ thì trả về chính nó → lợi nhuận bằng 0.
        function findYearStart(item) {
            const prefix = item.date.slice(0, 5); // "YYYY-"
            // processedData xếp mới → cũ nên phần tử cuối cùng khớp là kỳ sớm nhất
            return processedData.filter(d => d.date.startsWith(prefix)).pop() || null;
        }

        function totalOf(item) {
            return ['cash', 'savings', 'bonds', 'stocks', 'capital', 'gold', 'insurance']
                .reduce((sum, key) => sum + (item[key] || 0), 0);
        }

        // Tiền nạp ròng (rút là số âm) sau kỳ `from` đến hết kỳ `to`
        function depositsBetween(from, to) {
            return processedData
                .filter(d => d.date > from.date && d.date <= to.date)
                .reduce((sum, d) => sum + (d.deposit || 0), 0);
        }

        function formatPercent(profit, base) {
            if (!(base > 0)) return '—';
            const pct = profit / base * 100;
            return (pct > 0 ? '+' : '') + pct.toFixed(2) + '%';
        }

        function formatSigned(value) {
            return value < 0 ? '(- ' + formatCurrency(Math.abs(value)) + ')' : formatCurrency(value);
        }

        function trendOf(value) {
            return value > 0 ? 'gain' : value < 0 ? 'loss' : 'flat';
        }

        function showProfit(elementId, item, base) {
            const element = document.getElementById(elementId);
            if (!base) {
                delete element.dataset.trend;
                element.textContent = '-';
                return;
            }
            const profit = totalOf(item) - totalOf(base) - depositsBetween(base, item);
            element.dataset.trend = trendOf(profit);
            element.innerHTML = `${formatSigned(profit)} <span class="profit-pct">${formatPercent(profit, totalOf(base))}</span>`;
        }

        function updateSummary(latestData) {
            selectedItem = latestData;
            document.getElementById('cash').textContent = formatCurrency(latestData.cash || 0);
            document.getElementById('savings').textContent = formatCurrency(latestData.savings || 0);
            document.getElementById('bonds').textContent = formatCurrency(latestData.bonds || 0);
            document.getElementById('stocks').textContent = formatCurrency(latestData.stocks || 0);
            document.getElementById('capital').textContent = formatCurrency(latestData.capital || 0);
            document.getElementById('gold').textContent = formatCurrency(latestData.gold || 0);
            document.getElementById('insurance').textContent = formatCurrency(latestData.insurance || 0);

            const total = (latestData.cash || 0) + (latestData.savings || 0) + (latestData.bonds || 0) +
                (latestData.stocks || 0) + (latestData.capital || 0) + (latestData.gold || 0) +
                (latestData.insurance || 0);

            // Tính tài sản nhanh = Tổng cộng - Bảo hiểm
            const liquidAssets = total - (latestData.insurance || 0);

            document.getElementById('liquidAssets').textContent = formatCurrency(liquidAssets);
            document.getElementById('total').textContent = formatCurrency(total);

            showProfit('profit', latestData, processedData[processedData.indexOf(latestData) + 1]);
            showProfit('yearlyProfit', latestData, findYearStart(latestData));
        }

        // Create allocation table (replaces pie chart)
        function createAllocationChart(data) {
            const container = document.getElementById('allocationTableContainer');
            if (!container) return;

            // Destroy old chart reference if any
            if (charts.allocation) {
                try { charts.allocation.destroy(); } catch (e) { }
                charts.allocation = null;
            }

            const assetDefs = [
                { key: 'cash', label: 'Tiền mặt', target: allocTargets.cash },
                { key: 'savings', label: 'Tiết kiệm', target: allocTargets.savings },
                { key: 'bonds', label: 'Quỹ trái phiếu', target: allocTargets.bonds },
                { key: 'stocks', label: 'Chứng khoán', target: allocTargets.stocks },
                { key: 'capital', label: 'Vốn', target: allocTargets.capital },
                { key: 'gold', label: 'Vàng', target: allocTargets.gold },
                { key: 'insurance', label: 'Bảo hiểm', target: allocTargets.insurance },
            ];

            const values = assetDefs.map(a => data[a.key] || 0);
            const total = values.reduce((s, v) => s + v, 0);

            // Format số với dấu phẩy
            const fmt = formatCurrency;

            // Thang đo chung cho các thanh tỷ trọng
            const barMax = Math.max(...assetDefs.map((a, i) => Math.max(a.target, total > 0 ? values[i] / total * 100 : 0)));

            // Build rows
            let rows = '';
            assetDefs.forEach((a, i) => {
                const val = values[i];
                const pct = total > 0 ? (val / total * 100) : 0;
                const diff = pct - a.target;
                const diffSign = diff >= 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2);
                                // Số tiền cần thêm/bớt để về đúng mục tiêu (làm tròn đến triệu)
                const delta = Math.round((total * a.target / 100 - val) / 1e6) * 1e6;
                const advice = total <= 0 || Math.abs(diff) < 1 || delta === 0 ? 'Giữ nguyên'
                    : `${delta > 0 ? 'Mua thêm' : 'Giảm'} ${fmt(Math.abs(delta))}`;
                rows += `
                <tr>
                    <td class="alloc-label">${a.label}
                        <div class="alloc-bar" title="Thanh: tỷ trọng hiện tại. Vạch: mục tiêu">
                            <i style="width:${pct / barMax * 100}%"></i><b style="left:${a.target / barMax * 100}%"></b>
                        </div>
                    </td>
                    <td class="alloc-value">${fmt(val)}</td>
                    <td class="alloc-pct">${pct.toFixed(2)}</td>
                    <td class="alloc-target">${a.target}</td>
                    <td class="alloc-diff">${diffSign}</td>
                    <td class="alloc-advice">${advice}</td>
                </tr>`;
            });

            const totalPct = assetDefs.reduce((s, a) => s + a.target, 0);

            container.innerHTML = `
            <table class="alloc-table">
                <caption>GIÁ TRỊ TÀI SẢN NGÀY ${data.date.split('-').reverse().join('/')}</caption>
                <thead>
                    <tr>
                        <th>Tài sản</th>
                        <th>Giá trị hiện tại (đ)</th>
                        <th>Tỷ trọng (%)</th>
                        <th class="alloc-target-head">Mục tiêu %</th>
                        <th>Chênh lệch</th>
                        <th>Gợi ý tái cân bằng</th>
                    </tr>
                </thead>
                <tbody>
                    ${rows}
                </tbody>
                <tfoot>
                    <tr>
                        <td class="alloc-total-label">Tổng cộng</td>
                        <td class="alloc-value">${fmt(total)}</td>
                        <td class="alloc-pct">100</td>
                        <td class="alloc-target">${totalPct}</td>
                        <td></td>
                        <td></td>
                    </tr>
                </tfoot>
            </table>
            <p class="alloc-note">Gợi ý chuyển tiền giữa các loại để về đúng mục tiêu, không cần nạp thêm. Bỏ qua chênh lệch dưới 1 điểm %.</p>`;
        }


        // Create trend chart
        function createTrendChart(data) {
            const ctx = document.getElementById('assetTrendChart').getContext('2d');

            // Destroy existing chart if it exists
            if (charts.trend) {
                charts.trend.destroy();
            }

            // Đảo ngược dữ liệu để hiển thị theo thứ tự thời gian tăng dần
            const reversedData = [...data].reverse();

            // Format dates and prepare data
            const timestamps = reversedData.map(item => {
                const dateParts = item.date.split('-');
                if (dateParts.length === 3) {
                    return `${parseInt(dateParts[1])}/${dateParts[0]}`;
                }
                return item.date;
            });

            // Chuẩn bị dữ liệu riêng cho từng loại tài sản
            const cashData = reversedData.map(item => item.cash || 0);
            const savingsData = reversedData.map(item => item.savings || 0);
            const bondsData = reversedData.map(item => item.bonds || 0);
            const stocksData = reversedData.map(item => item.stocks || 0);
            const capitalData = reversedData.map(item => item.capital || 0);
            const goldData = reversedData.map(item => item.gold || 0);
            const insuranceData = reversedData.map(item => item.insurance || 0);

            // Bảng màu đẹp theo phong cách Apple
            const assetColors = {
                cash: {
                    fill: monoFill('solid'),
                    border: EDGE,
                    swatch: 'solid',
                    label: 'Tiền mặt'
                },
                savings: {
                    fill: monoFill('blank'),
                    border: EDGE,
                    swatch: 'blank',
                    label: 'Tiết kiệm'
                },
                bonds: {
                    fill: monoFill('diagonal'),
                    border: EDGE,
                    swatch: 'diagonal',
                    label: 'Quỹ trái phiếu'
                },
                stocks: {
                    fill: monoFill('dots'),
                    border: EDGE,
                    swatch: 'dots',
                    label: 'Chứng khoán'
                },
                capital: {
                    fill: monoFill('gray'),
                    border: EDGE,
                    swatch: 'gray',
                    label: 'Vốn'
                },
                gold: {
                    fill: monoFill('horizontal'),
                    border: EDGE,
                    swatch: 'horizontal',
                    label: 'Vàng'
                },
                insurance: {
                    fill: monoFill('cross'),
                    border: EDGE,
                    swatch: 'cross',
                    label: 'Bảo hiểm'
                }
            };

            // Tạo custom legend ngoài biểu đồ
            createCustomLegend(assetColors);

            charts.trend = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: timestamps,
                    datasets: [
                        {
                            label: 'Tiền mặt',
                            data: cashData,
                            backgroundColor: assetColors.cash.fill,
                            borderColor: assetColors.cash.border,
                            borderWidth: 1,
                            stack: 'Stack 0',
                            hoverBackgroundColor: assetColors.cash.fill,
                            barPercentage: 0.8,
                            categoryPercentage: 0.9
                        },
                        {
                            label: 'Tiết kiệm',
                            data: savingsData,
                            backgroundColor: assetColors.savings.fill,
                            borderColor: assetColors.savings.border,
                            borderWidth: 1,
                            stack: 'Stack 0',
                            hoverBackgroundColor: assetColors.savings.fill,
                            barPercentage: 0.8,
                            categoryPercentage: 0.9
                        },
                        {
                            label: 'Quỹ trái phiếu',
                            data: bondsData,
                            backgroundColor: assetColors.bonds.fill,
                            borderColor: assetColors.bonds.border,
                            borderWidth: 1,
                            stack: 'Stack 0',
                            hoverBackgroundColor: assetColors.bonds.fill,
                            barPercentage: 0.8,
                            categoryPercentage: 0.9
                        },
                        {
                            label: 'Chứng khoán',
                            data: stocksData,
                            backgroundColor: assetColors.stocks.fill,
                            borderColor: assetColors.stocks.border,
                            borderWidth: 1,
                            stack: 'Stack 0',
                            hoverBackgroundColor: assetColors.stocks.fill,
                            barPercentage: 0.8,
                            categoryPercentage: 0.9
                        },
                        {
                            label: 'Vốn',
                            data: capitalData,
                            backgroundColor: assetColors.capital.fill,
                            borderColor: assetColors.capital.border,
                            borderWidth: 1,
                            stack: 'Stack 0',
                            hoverBackgroundColor: assetColors.capital.fill,
                            barPercentage: 0.8,
                            categoryPercentage: 0.9
                        },
                        {
                            label: 'Vàng',
                            data: goldData,
                            backgroundColor: assetColors.gold.fill,
                            borderColor: assetColors.gold.border,
                            borderWidth: 1,
                            stack: 'Stack 0',
                            hoverBackgroundColor: assetColors.gold.fill,
                            barPercentage: 0.8,
                            categoryPercentage: 0.9
                        },
                        {
                            label: 'Bảo hiểm',
                            data: insuranceData,
                            backgroundColor: assetColors.insurance.fill,
                            borderColor: assetColors.insurance.border,
                            borderWidth: 1,
                            stack: 'Stack 0',
                            hoverBackgroundColor: assetColors.insurance.fill,
                            barPercentage: 0.8,
                            categoryPercentage: 0.9
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: {
                            display: false // Ẩn legend mặc định để sử dụng custom legend
                        },
                        tooltip: {
                            padding: 12,
                            boxPadding: 6,
                            usePointStyle: true,
                            callbacks: {
                                title: function (context) {
                                    return context[0].label;
                                },
                                label: function (context) {
                                    return context.dataset.label + ': ' + formatCurrency(context.raw) + ' VND';
                                },
                                footer: function (context) {
                                    let total = 0;
                                    context.forEach(item => {
                                        // Lấy index của điểm dữ liệu hiện tại
                                        const dataIndex = item.dataIndex;

                                        // Tính tổng của tất cả các dataset tại điểm này
                                        charts.trend.data.datasets.forEach(dataset => {
                                            total += dataset.data[dataIndex] || 0;
                                        });
                                    });
                                    return 'Tổng: ' + formatCurrency(total) + ' VND';
                                }
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: {
                                display: false,
                                drawBorder: false
                            },
                            ticks: {
                                font: {
                                    size: 11
                                }
                            }
                        },
                        y: {
                            stacked: true,
                            beginAtZero: true,
                            grid: {
                                borderDash: [4, 4],
                                color: isModern ? '#e7e7e7' : '#ccc'
                            },
                            ticks: {
                                font: {
                                    size: 11
                                },
                                callback: function (value) {
                                    return formatCompact(value);
                                }
                            }
                        }
                    },
                    animation: {
                        duration: 1000,
                        easing: 'easeOutQuart'
                    }
                }
            });

            // Add click event to custom legend items for toggling datasets
            addLegendClickHandlers();
        }

        // ==========================================
        // KHU VỰC BÁO CÁO PHÂN TÍCH TÀI CHÍNH MỚI
        // ==========================================

        // 1. Biểu đồ Đường Tăng Trưởng (Line Chart - Trục kép)
        function createGrowthChart(data) {
            const ctx = document.getElementById('growthLineChart').getContext('2d');

            if (charts.growth) {
                charts.growth.destroy();
            }

            // Lấy dữ liệu theo thời gian (tăng dần)
            const reversedData = [...data].reverse();

            const timestamps = reversedData.map(item => {
                const parts = item.date.split('-');
                return parts.length === 3 ? `${parseInt(parts[1])}/${parts[0]}` : item.date;
            });

            // Tính tổng tài sản
            const totalAssets = reversedData.map(item =>
                (item.cash || 0) + (item.savings || 0) + (item.bonds || 0) +
                (item.stocks || 0) + (item.capital || 0) + (item.gold || 0) + (item.insurance || 0)
            );

            // Tính lợi nhuận từng tháng
            const monthlyProfit = [];
            for (let i = 0; i < totalAssets.length; i++) {
                if (i === 0) {
                    monthlyProfit.push(0); // Tháng đầu tiên lấy lợi nhuận 0
                } else {
                    monthlyProfit.push(totalAssets[i] - totalAssets[i - 1] - (reversedData[i].deposit || 0));
                }
            }

            charts.growth = new Chart(ctx, {
                type: 'line',
                data: {
                    labels: timestamps,
                    datasets: [
                        {
                            label: 'Lợi Nhuận ròng',
                            data: monthlyProfit,
                            type: 'bar',
                            backgroundColor: monthlyProfit.map(p => p >= 0 ? tone('diagonal', '#0aac23') : tone('solid', '#dc3c3d')),
                            borderColor: EDGE,
                            borderWidth: 1,
                            yAxisID: 'y1'
                        },
                        {
                            label: 'Tổng Tài Sản',
                            data: totalAssets,
                            borderColor: LINE,
                            backgroundColor: '#fff',
                            borderWidth: 2,
                            pointBackgroundColor: '#fff',
                            pointBorderColor: LINE,
                            pointBorderWidth: 2,
                            pointRadius: 4,
                            pointHoverRadius: 6,
                            fill: false,
                            tension: 0,
                            yAxisID: 'y'
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: {
                        mode: 'index',
                        intersect: false,
                    },
                    plugins: {
                        legend: {
                            position: 'top',
                            labels: {
                                boxWidth: 14
                            }
                        },
                        tooltip: {
                            callbacks: {
                                label: function (context) {
                                    return context.dataset.label + ': ' + formatCurrency(context.raw) + ' VND';
                                }
                            }
                        }
                    },
                    scales: {
                        y: {
                            type: 'linear',
                            display: true,
                            position: 'left',
                            title: {
                                display: true,
                                text: 'Tổng Tài Sản'
                            },
                            ticks: {
                                callback: value => formatCompact(value)
                            }
                        },
                        y1: {
                            type: 'linear',
                            display: true,
                            position: 'right',
                            grid: {
                                drawOnChartArea: false,
                            },
                            title: {
                                display: true,
                                text: 'Lợi Nhuận'
                            },
                            ticks: {
                                callback: value => formatCompact(value)
                            }
                        }
                    }
                }
            });
        }

        // 2. Biểu đồ Cấu trúc Tài sản theo Thời gian (Stacked Bar Chart - ổn định hơn Stacked Area)
        function createStructureChart(data) {
            const ctx = document.getElementById('structureAreaChart').getContext('2d');

            if (charts.structure) {
                charts.structure.destroy();
            }

            const reversedData = [...data].reverse();
            const timestamps = reversedData.map(item => {
                const parts = item.date.split('-');
                return parts.length === 3 ? `${parseInt(parts[1])}/${parts[0]}` : item.date;
            });

            const datasets = [
                { label: 'Tiền mặt', key: 'cash', color: monoFill('solid'), borderColor: EDGE },
                { label: 'Tiết kiệm', key: 'savings', color: monoFill('blank'), borderColor: EDGE },
                { label: 'Quỹ trái phiếu', key: 'bonds', color: monoFill('diagonal'), borderColor: EDGE },
                { label: 'Chứng khoán', key: 'stocks', color: monoFill('dots'), borderColor: EDGE },
                { label: 'Vốn', key: 'capital', color: monoFill('gray'), borderColor: EDGE },
                { label: 'Vàng', key: 'gold', color: monoFill('horizontal'), borderColor: EDGE },
                { label: 'Bảo hiểm', key: 'insurance', color: monoFill('cross'), borderColor: EDGE }
            ];

            const chartDatasets = datasets.map(ds => ({
                label: ds.label,
                data: reversedData.map(item => item[ds.key] || 0),
                backgroundColor: ds.color,
                borderColor: ds.borderColor,
                borderWidth: 1,
                stack: 'Stack 0'
            }));

            charts.structure = new Chart(ctx, {
                type: 'bar',
                data: { labels: timestamps, datasets: chartDatasets },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: { boxWidth: 14 }
                        },
                        tooltip: {
                            callbacks: {
                                label: (ctx) => `${ctx.dataset.label}: ${formatCompact(ctx.raw)} VND`,
                                footer: (items) => 'Tổng: ' + formatCompact(items.reduce((s, i) => s + i.raw, 0)) + ' VND'
                            }
                        }
                    },
                    scales: {
                        x: { grid: { display: false }, stacked: true },
                        y: {
                            stacked: true,
                            ticks: { callback: v => formatCompact(v) },
                            title: { display: true, text: 'Cấu trúc định giá (VND)' }
                        }
                    }
                }
            });
        }

        // 3. Biểu đồ Thác nước (Waterfall Chart) - phân tích biến động tháng gần nhất
        function createVarianceChart(data) {
            const ctx = document.getElementById('varianceWaterfallChart').getContext('2d');

            if (charts.variance) {
                charts.variance.destroy();
            }

            if (data.length < 2) {
                // Not enough data for variance
                // Draw a fallback
                charts.variance = new Chart(ctx, {
                    type: 'bar',
                    data: { labels: ['Chưa đủ dữ liệu'], datasets: [{ data: [0] }] },
                    options: {
                        plugins: { title: { display: true, text: 'Cần ít nhất 2 tháng dữ liệu để phân tích biến động' } }
                    }
                });
                return;
            }

            // Lấy tháng mới nhất [0] và tháng trước đó [1]
            const currentMonth = data[0];
            const prevMonth = data[1];

            const keys = ['cash', 'savings', 'bonds', 'stocks', 'capital', 'gold', 'insurance'];
            const labelsMap = {
                cash: 'Tiền mặt', savings: 'Tiết kiệm', bonds: 'Quỹ trái phiếu', stocks: 'Chứng khoán',
                capital: 'Vốn', gold: 'Vàng', insurance: 'Bảo hiểm'
            };

            // Helper: format date string YYYY-MM-DD → MM/YYYY
            function formatDateLabel(dateStr) {
                if (!dateStr) return '';
                const parts = dateStr.split('-');
                if (parts.length >= 2) {
                    return `${parseInt(parts[1])}/${parts[0]}`;
                }
                return dateStr;
            }

            const variances = keys.map(key => {
                return (currentMonth[key] || 0) - (prevMonth[key] || 0);
            });

            const waterfallData = [];
            const tooltipTexts = [];
            let cumulative = 0;
            const bgColors = [];

            const totalPrev = keys.reduce((sum, key) => sum + (prevMonth[key] || 0), 0);
            const totalCurrent = keys.reduce((sum, key) => sum + (currentMonth[key] || 0), 0);

            // Bar đầu: Tổng tháng trước
            waterfallData.push([0, totalPrev]);
            bgColors.push(monoFill('solid'));
            tooltipTexts.push(`Tổng tháng ${formatDateLabel(prevMonth.date)}: ${formatCurrency(totalPrev)} VND`);

            cumulative = totalPrev;

            // Các bar biến động theo từng hạng mục
            keys.forEach((key, index) => {
                const diff = variances[index];
                if (diff === 0) return;

                waterfallData.push([cumulative, cumulative + diff]);
                cumulative += diff;
                bgColors.push(diff > 0 ? tone('blank', '#0aac23') : tone('diagonal', '#dc3c3d'));
                tooltipTexts.push(`${labelsMap[key]}: ${diff > 0 ? '+' : ''}${formatCurrency(diff)} VND`);
            });

            // Bar cuối: Tổng tháng hiện tại
            waterfallData.push([0, totalCurrent]);
            bgColors.push(monoFill('solid'));
            tooltipTexts.push(`Tổng tháng ${formatDateLabel(currentMonth.date)}: ${formatCurrency(totalCurrent)} VND`);

            // Nhãn trục X — phải khớp với số lượng bars
            const finalLabels = [`Đầu ${formatDateLabel(prevMonth.date)}`];
            keys.forEach(key => {
                if ((currentMonth[key] || 0) - (prevMonth[key] || 0) !== 0) {
                    finalLabels.push(labelsMap[key]);
                }
            });
            finalLabels.push(`Cuối ${formatDateLabel(currentMonth.date)}`);

            // Scale y để biểu đồ không bắt đầu từ 0 mà zoom gần vào vùng biến động
            const allValues = waterfallData.flat();
            const minVal = Math.min(...allValues) * 0.98;
            const maxVal = Math.max(...allValues) * 1.02;

            charts.variance = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: finalLabels,
                    datasets: [{
                        label: 'Biến động',
                        data: waterfallData,
                        backgroundColor: bgColors,
                        borderWidth: 1,
                        borderColor: EDGE
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                label: function (context) {
                                    return tooltipTexts[context.dataIndex] || '';
                                }
                            }
                        }
                    },
                    scales: {
                        y: {
                            min: minVal,
                            max: maxVal,
                            ticks: {
                                callback: value => formatCompact(value)
                            }
                        }
                    }
                }
            });
        }

        // 4. Biểu đồ Phân bổ Mức độ Thanh khoản (Donut Chart)
        function createLiquidityChart(data) {
            const ctx = document.getElementById('liquidityDonutChart').getContext('2d');

            if (charts.liquidity) {
                charts.liquidity.destroy();
            }

            const currentData = Array.isArray(data) ? data[0] : data;

            const highLiquidity = (currentData.cash || 0) + (currentData.savings || 0);
            const mediumLiquidity = (currentData.gold || 0) + (currentData.stocks || 0) + (currentData.bonds || 0);
            const lowLiquidity = (currentData.capital || 0) + (currentData.insurance || 0);

            const liquidityValues = [highLiquidity, mediumLiquidity, lowLiquidity];
            const total = liquidityValues.reduce((a, b) => a + b, 0);

            // Plugin vẽ text ở trung tâm của Donut
            const centerTextPlugin = {
                id: 'center-text',
                afterDraw(chart) {
                    const { ctx: c, chartArea: { width, height, top, left } } = chart;
                    c.save();
                    const centerX = left + width / 2;
                    const centerY = top + height / 2;
                    c.textAlign = 'center';
                    c.textBaseline = 'middle';
                    c.fillStyle = isModern ? '#191919' : '#000';
                    c.font = `13px ${CHART_FONT}`;
                    c.fillText('Tổng TN', centerX, centerY - 12);
                    c.fillStyle = isModern ? '#191919' : '#000';
                    c.font = `bold 15px ${CHART_FONT}`;
                    c.fillText(formatCompact(total), centerX, centerY + 8);
                    c.restore();
                }
            };

            charts.liquidity = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels: [
                        'TK Cao (Tiền mặt, Tiết kiệm)',
                        'TK Vừa (Vàng, CK, TP)',
                        'TK Thấp (Vốn, Bảo hiểm)'
                    ],
                    datasets: [{
                        data: liquidityValues,
                        backgroundColor: ['solid', 'diagonal', 'blank'].map(monoFill),
                        hoverOffset: 6,
                        borderWidth: 2,
                        borderColor: EDGE
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '62%',
                    plugins: {
                        legend: {
                            position: 'bottom',
                            labels: { boxWidth: 14 }
                        },
                        tooltip: {
                            callbacks: {
                                label: function (context) {
                                    const value = context.raw;
                                    const percentage = total > 0 ? (value / total * 100).toFixed(1) : 0;
                                    return `${percentage}%  (${formatCompact(value)} VND)`;
                                }
                            }
                        }
                    }
                },
                plugins: [centerTextPlugin]
            });
        }


        // Create custom legend outside of chart
        function createCustomLegend(assetColors) {
            const legendContainer = document.getElementById('chartLegend');
            if (!legendContainer) return;

            // Clear existing legends
            legendContainer.innerHTML = '';

            // Create legend items
            for (const key in assetColors) {
                const item = document.createElement('div');
                item.className = 'chart-legend-item';
                item.dataset.assetType = key;

                const colorBox = document.createElement('span');
                colorBox.className = 'chart-legend-color';
                colorBox.style.backgroundImage = `url(${monoTile(assetColors[key].swatch).toDataURL()})`;

                const label = document.createElement('span');
                label.textContent = assetColors[key].label;

                item.appendChild(colorBox);
                item.appendChild(label);
                legendContainer.appendChild(item);
            }
        }

        // Add click handlers to custom legend items
        function addLegendClickHandlers() {
            const legendItems = document.querySelectorAll('.chart-legend-item');

            legendItems.forEach(item => {
                item.addEventListener('click', function () {
                    const assetType = this.dataset.assetType;
                    const index = getDatasetIndexByAssetType(assetType);

                    if (index !== -1 && charts.trend) {
                        // Toggle visibility
                        const isHidden = charts.trend.isDatasetHidden(index);
                        charts.trend.setDatasetVisibility(index, isHidden);

                        // Update style
                        if (isHidden) {
                            this.style.opacity = '1';
                            this.style.textDecoration = 'none';
                        } else {
                            this.style.opacity = '0.5';
                            this.style.textDecoration = 'line-through';
                        }

                        charts.trend.update();
                    }
                });
            });
        }

        // Helper function to get dataset index by asset type
        function getDatasetIndexByAssetType(assetType) {
            if (!charts.trend || !charts.trend.data || !charts.trend.data.datasets) return -1;

            const assetTypeToLabel = {
                'cash': 'Tiền mặt',
                'savings': 'Tiết kiệm',
                'bonds': 'Quỹ trái phiếu',
                'stocks': 'Chứng khoán',
                'capital': 'Vốn',
                'gold': 'Vàng',
                'insurance': 'Bảo hiểm'
            };

            const label = assetTypeToLabel[assetType];

            return charts.trend.data.datasets.findIndex(dataset => dataset.label === label);
        }

        // Update detail table
        function updateDetailTable(data) {
            const tableBody = document.getElementById('tableBody');
            tableBody.innerHTML = '';

            // Kiểm tra màn hình nhỏ để tối ưu hiển thị
            const isSmallScreen = window.innerWidth < 768;

            data.forEach((item, index) => {
                const total = (item.cash || 0) + (item.savings || 0) + (item.bonds || 0) +
                    (item.stocks || 0) + (item.capital || 0) + (item.gold || 0) +
                    (item.insurance || 0);

                // Định dạng ngày hiển thị
                let displayDate = item.date;
                try {
                    const dateParts = item.date.split('-');
                    if (dateParts.length === 3) {
                        // Hiển thị định dạng DD/MM/YYYY
                        displayDate = `${dateParts[2]}/${dateParts[1]}/${dateParts[0]}`;
                    }
                } catch (error) {
                    console.error('Error formatting date:', error);
                }

                // Tính biến động % so với kỳ trước (index+1 là kỳ cũ hơn vì data sắp xếp giảm dần)
                const prevItem = index < data.length - 1 ? data[index + 1] : null;
                let bienDongHTML = '<span >—</span>';
                if (prevItem) {
                    const prevTotal = (prevItem.cash || 0) + (prevItem.savings || 0) + (prevItem.bonds || 0) +
                        (prevItem.stocks || 0) + (prevItem.capital || 0) + (prevItem.gold || 0) +
                        (prevItem.insurance || 0);
                    if (prevTotal > 0) {
                        const pct = ((total - prevTotal) / prevTotal * 100);
                        const pctStr = (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%';
                                                const icon = pct > 0 ? '▲' : pct < 0 ? '▼' : '●';
                        bienDongHTML = `<span style="font-weight:600;" data-trend="${trendOf(pct)}">${icon} ${pctStr}</span>`;
                    }
                }

                const row = document.createElement('tr');
                row.style.cursor = 'pointer';
                row.classList.add('table-row-clickable');

                // Thêm event listener để cập nhật biểu đồ và tổng tài sản khi click vào row
                row.addEventListener('click', function (e) {
                    // Không trigger nếu click vào nút xoá
                    if (!e.target.closest('.delete-btn')) {
                        // Highlight row được chọn
                        document.querySelectorAll('#tableBody tr.table-row-clickable').forEach(r => {
                            r.classList.remove('table-active');
                        });
                        row.classList.add('table-active');

                        // Cập nhật biểu đồ và tổng tài sản với dữ liệu của row này
                        createAllocationChart(item);
                        updateSummary(item);
                    }
                });

                // Tạo nội dung khác nhau tùy theo kích thước màn hình
                if (isSmallScreen) {
                    // Tối ưu cho màn hình nhỏ
                    row.innerHTML = `
                        <td>${displayDate}</td>
                        <td>${formatCurrency(item.cash || 0)}</td>
                        <td>${formatCurrency(item.savings || 0)}</td>
                        <td>${formatCurrency(total)}</td>
                        <td>
                            <button class="btn btn-sm btn-danger delete-btn" data-date="${item.date}" 
                            data-bs-toggle="tooltip" title="Xoá dữ liệu ngày ${displayDate}">Xoá</button>
                        </td>
                    `;
                    // Thêm một dòng chi tiết có thể mở rộng (collapse)
                    const detailRow = document.createElement('tr');
                    detailRow.className = 'collapse';
                    detailRow.id = `detail-${item.date.replace(/-/g, '')}`;
                    detailRow.innerHTML = `
                        <td colspan="5">
                            <div class="card card-body p-2 bg-light">
                                <div class="row g-2">
                                    <div class="col-6">
                                        <strong>Quỹ trái phiếu:</strong> ${formatCurrency(item.bonds || 0)}
                                    </div>
                                    <div class="col-6">
                                        <strong>Chứng khoán:</strong> ${formatCurrency(item.stocks || 0)}
                                    </div>
                                    <div class="col-6">
                                        <strong>Vốn:</strong> ${formatCurrency(item.capital || 0)}
                                    </div>
                                    <div class="col-6">
                                        <strong>Vàng:</strong> ${formatCurrency(item.gold || 0)}
                                    </div>
                                    <div class="col-6">
                                        <strong>Bảo hiểm:</strong> ${formatCurrency(item.insurance || 0)}
                                    </div>
                                    <div class="col-6">
                                        <strong>Biến động:</strong> ${bienDongHTML}
                                    </div>
                                </div>
                            </div>
                        </td>
                    `;

                    // Thêm nút hiện/ẩn chi tiết vào dòng đầu
                    const firstCell = row.querySelector('td:first-child');
                    firstCell.innerHTML = `
                        <a href="#" data-bs-toggle="collapse" data-bs-target="#detail-${item.date.replace(/-/g, '')}" 
                           class="text-decoration-none d-flex align-items-center">
                            <i class="bi bi-chevron-down me-1"></i>${displayDate}
                        </a>
                    `;

                    tableBody.appendChild(row);
                    tableBody.appendChild(detailRow);
                } else {
                    // Hiển thị đầy đủ cho màn hình lớn (CSS sẽ ẩn col-hide-mobile trên mobile)
                    row.innerHTML = `
                        <td>${displayDate}</td>
                        <td>${formatCurrency(item.cash || 0)}</td>
                        <td class="col-hide-mobile">${formatCurrency(item.savings || 0)}</td>
                        <td class="col-hide-mobile">${formatCurrency(item.bonds || 0)}</td>
                        <td class="col-hide-mobile">${formatCurrency(item.stocks || 0)}</td>
                        <td class="col-hide-mobile">${formatCurrency(item.capital || 0)}</td>
                        <td class="col-hide-mobile">${formatCurrency(item.gold || 0)}</td>
                        <td class="col-hide-mobile">${formatCurrency(item.insurance || 0)}</td>
                        <td class="fw-bold">${formatCurrency(total)}</td>
                        <td class="col-hide-mobile">${bienDongHTML}</td>
                        <td>
                            <button class="btn btn-sm btn-danger delete-btn" data-date="${item.date}">Xoá</button>
                        </td>
                    `;

                    // Re-add event listener sau khi set innerHTML
                    row.addEventListener('click', function (e) {
                        if (!e.target.closest('.delete-btn')) {
                            document.querySelectorAll('#tableBody tr.table-row-clickable').forEach(r => {
                                r.classList.remove('table-active');
                            });
                            row.classList.add('table-active');

                            createAllocationChart(item);
                            updateSummary(item);
                        }
                    });

                    tableBody.appendChild(row);
                }

                // Thêm event listener cho nút xoá
                const deleteBtn = row.querySelector('.delete-btn');
                deleteBtn.addEventListener('click', function () {
                    deleteDataByDate(item.date);
                });
            });

            // Khởi tạo tooltips nếu cần
            if (typeof bootstrap !== 'undefined') {
                const tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'));
                tooltipTriggerList.map(function (tooltipTriggerEl) {
                    return new bootstrap.Tooltip(tooltipTriggerEl);
                });
            }
        }

        // Filter data by time range
        function filterDataByTimeRange(months) {

            // Xác định dataset cần dùng
            const filteredData = (months === 'all')
                ? processedData
                : processedData.slice(0, parseInt(months) || processedData.length);

            if (!filteredData || filteredData.length === 0) {
                console.warn("No data to display for time range:", months);
                return;
            }


            // Cập nhật toàn bộ UI với filtered data
            updateDetailTable(filteredData);
            createTrendChart(filteredData);
            createGrowthChart(filteredData);
            createStructureChart(filteredData);
            createVarianceChart(filteredData);
            createLiquidityChart(filteredData);
            // Phân bổ đi theo kỳ đang hiển thị ở các ô tổng quan
            createAllocationChart(selectedItem || filteredData[0]);
        }

        // Bảng tổng kết từng năm (năm mới nhất ở trên)
        function renderYearlyTable() {
            const body = document.getElementById('yearlyBody');
            const years = [...new Set(processedData.map(d => d.date.slice(0, 4)))];
            body.innerHTML = years.map(year => {
                const items = processedData.filter(d => d.date.startsWith(year));
                const end = items[0];
                const start = items[items.length - 1];
                const deposits = depositsBetween(start, end);
                const profit = totalOf(end) - totalOf(start) - deposits;
                const month = d => Number(d.date.slice(5, 7));
                return `<tr>
                    <td>${year} <small>(T${month(start)}–T${month(end)})</small></td>
                    <td>${formatCurrency(totalOf(start))}</td>
                    <td>${formatCurrency(totalOf(end))}</td>
                    <td>${formatSigned(deposits)}</td>
                    <td data-trend="${trendOf(profit)}">${formatSigned(profit)}</td>
                    <td data-trend="${trendOf(profit)}">${formatPercent(profit, totalOf(start))}</td>
                </tr>`;
            }).join('');
        }

        // Mục tiêu tài sản, lưu trên trình duyệt này
        function renderGoal() {
            const output = document.getElementById('goalResult');
            let goal = null;
            try { goal = JSON.parse(readStore(`goal:${userId}`)); } catch (e) { /* dữ liệu hỏng thì bỏ qua */ }
            if (!goal || !processedData.length) {
                output.textContent = 'Chưa đặt mục tiêu.';
                return;
            }
            document.getElementById('goalAmount').value = goal.amount;
            document.getElementById('goalDate').value = goal.date;

            const latest = processedData[0];
            const total = totalOf(latest);
            const percent = total / goal.amount * 100;
            const gap = goal.amount - total;
            const months = (Number(goal.date.slice(0, 4)) - Number(latest.date.slice(0, 4))) * 12
                + Number(goal.date.slice(5, 7)) - Number(latest.date.slice(5, 7));

            let advice;
            if (gap <= 0) advice = 'Đã đạt mục tiêu.';
            else if (months <= 0) advice = `Đã đến hạn, còn thiếu ${formatCurrency(gap)}.`;
            else advice = `Còn thiếu ${formatCurrency(gap)} trong ${months} tháng, tức cần thêm ${formatCurrency(Math.ceil(gap / months))} mỗi tháng (chưa tính lãi).`;

            output.innerHTML = `
                <div class="goal-bar"><div style="width:${Math.min(percent, 100).toFixed(1)}%"></div></div>
                <p><strong>${percent.toFixed(1)}%</strong> của ${formatCurrency(goal.amount)}, hạn ${goal.date.split('-').reverse().join('/')}. ${advice}</p>`;
        }

        document.getElementById('goalForm').addEventListener('submit', e => {
            e.preventDefault();
            const amount = Number(document.getElementById('goalAmount').value);
            const date = document.getElementById('goalDate').value;
            if (!(amount > 0) || !date) return;
            writeStore(`goal:${userId}`, JSON.stringify({ amount, date }));
            renderGoal();
        });

        const savingsBook = window.initSavings({ supabaseClient, userId, formatCurrency });

        // ===== Mục tiêu phân bổ: lưu trong hồ sơ tài khoản Supabase nên đồng bộ mọi thiết bị =====
        const targetForm = document.getElementById('targetForm');
        const targetInputs = [...targetForm.querySelectorAll('input[data-key]')];
        const targetStatus = document.getElementById('targetStatus');

        // Chỉ nhận bộ tỷ lệ đủ 7 loại, không âm và tổng đúng 100
        function isValidTargets(targets) {
            const values = Object.keys(DEFAULT_TARGETS).map(key => targets?.[key]);
            return values.every(v => Number.isFinite(v) && v >= 0)
                && Math.abs(values.reduce((sum, v) => sum + v, 0) - 100) < 0.001;
        }

        function readTargetInputs() {
            return Object.fromEntries(targetInputs.map(input =>
                [input.dataset.key, input.value === '' ? NaN : Number(input.value)]));
        }

        function showTargetSum() {
            const sum = targetInputs.reduce((total, input) => total + (Number(input.value) || 0), 0);
            const valid = isValidTargets(readTargetInputs());
            targetStatus.textContent = `Tổng: ${Math.round(sum * 100) / 100}%` + (valid ? '' : ' (phải đủ 7 ô và đúng 100%)');
            document.getElementById('saveTargetBtn').disabled = !valid;
        }

        function fillTargetInputs(targets) {
            targetInputs.forEach(input => { input.value = targets[input.dataset.key]; });
            showTargetSum();
        }

        function redrawAllocation() {
            const item = selectedItem || processedData[0];
            if (item) createAllocationChart(item);
        }

        async function loadTargets() {
            const { data, error } = await supabaseClient.auth.getUser();
            if (error) {
                showError('Không tải được mục tiêu phân bổ, đang dùng tỷ lệ mặc định: ' + error.message);
                return;
            }
            const saved = data.user?.user_metadata?.alloc_targets;
            if (isValidTargets(saved)) {
                allocTargets = saved;
                redrawAllocation();
            }
        }

        document.getElementById('editTargetBtn').addEventListener('click', () => {
            targetForm.hidden = !targetForm.hidden;
            if (!targetForm.hidden) fillTargetInputs(allocTargets);
        });
        document.getElementById('cancelTargetBtn').addEventListener('click', () => { targetForm.hidden = true; });
        document.getElementById('resetTargetBtn').addEventListener('click', () => fillTargetInputs(DEFAULT_TARGETS));
        targetForm.addEventListener('input', showTargetSum);

        targetForm.addEventListener('submit', async e => {
            e.preventDefault();
            const targets = readTargetInputs();
            if (!isValidTargets(targets)) return;

            const save = document.getElementById('saveTargetBtn');
            save.disabled = true;
            const { error } = await supabaseClient.auth.updateUser({ data: { alloc_targets: targets } });
            save.disabled = false;

            if (error) {
                targetStatus.textContent = 'Chưa lưu được: ' + error.message;
                return;
            }
            allocTargets = targets;
            targetForm.hidden = true;
            redrawAllocation();
        });
        loadTargets();

        const etfBook = window.initEtf({ supabaseClient, userId, formatCurrency });

        const fundBook = window.initFund({ supabaseClient, userId, formatCurrency });

        const cryptoBook = window.initCrypto({ supabaseClient, userId, formatCurrency });

        // Nút ẩn/hiện số tiền
        const hideMoneyBtn = document.getElementById('hideMoneyBtn');

        function applyMoneyVisibility() {
            document.body.classList.toggle('hide-money', moneyHidden);
            hideMoneyBtn.textContent = moneyHidden ? 'Hiện số tiền' : 'Ẩn số tiền';
        }

        hideMoneyBtn.addEventListener('click', () => {
            moneyHidden = !moneyHidden;
            writeStore('hideMoney', moneyHidden ? '1' : '0');
            applyMoneyVisibility();
            savingsBook.render();
            etfBook.render();
            fundBook.render();
            cryptoBook.render();
            if (!processedData.length) return;
            const item = selectedItem || processedData[0];
            filterDataByTimeRange(document.getElementById('timeRangeSelect').value);
            updateSummary(item);
            createAllocationChart(item);
            renderYearlyTable();
            renderGoal();
        });
        applyMoneyVisibility();

        // Set up time range dropdown listener
        function setupTimeRangeListener() {
            const timeRangeSelect = document.getElementById('timeRangeSelect');
            if (timeRangeSelect) {
                // Remove any existing event listeners to avoid duplicates
                const newSelect = timeRangeSelect.cloneNode(true);
                timeRangeSelect.parentNode.replaceChild(newSelect, timeRangeSelect);

                // Add event listener to the new select element
                newSelect.addEventListener('change', function () {
                    filterDataByTimeRange(this.value);
                });

                // Apply initial filtering based on current value
                filterDataByTimeRange(newSelect.value);

            } else {
                console.error("Time range select element not found");
            }
        }

        // Thêm dữ liệu vào database
        async function addData(dataObj) {
            try {
                // Tạo array các đối tượng cho mỗi loại tài sản
                const dataArray = [];
                const date = dataObj.date;

                // Thêm Cash nếu có giá trị
                if (dataObj.cash > 0) {
                    dataArray.push({
                        user_id: userId,
                        date: date,
                        category: 'Cash',
                        amount: dataObj.cash
                    });
                }

                // Thêm Saving nếu có giá trị
                if (dataObj.savings > 0) {
                    dataArray.push({
                        user_id: userId,
                        date: date,
                        category: 'Saving',
                        amount: dataObj.savings
                    });
                }

                // Thêm Bond Fund nếu có giá trị
                if (dataObj.bonds > 0) {
                    dataArray.push({
                        user_id: userId,
                        date: date,
                        category: 'Bond Fund',
                        amount: dataObj.bonds
                    });
                }

                // Thêm Security nếu có giá trị
                if (dataObj.stocks > 0) {
                    dataArray.push({
                        user_id: userId,
                        date: date,
                        category: 'Security',
                        amount: dataObj.stocks
                    });
                }

                // Thêm Capital nếu có giá trị
                if (dataObj.capital > 0) {
                    dataArray.push({
                        user_id: userId,
                        date: date,
                        category: 'Capital',
                        amount: dataObj.capital
                    });
                }

                // Thêm Gold nếu có giá trị
                if (dataObj.gold > 0) {
                    dataArray.push({
                        user_id: userId,
                        date: date,
                        category: 'Gold',
                        amount: dataObj.gold
                    });
                }

                // Thêm Insurance nếu có giá trị
                if (dataObj.insurance > 0) {
                    dataArray.push({
                        user_id: userId,
                        date: date,
                        category: 'Insurance',
                        amount: dataObj.insurance
                    });
                }

                if (dataArray.length === 0) {
                    throw new Error('Không có dữ liệu nào được nhập');
                }

                // Kiểm tra xem ngày đã tồn tại chưa
                const { data: existingData, error: checkError } = await supabaseClient
                    .from('taichinh')
                    .select('category, amount')
                    .eq('user_id', userId)
                    .eq('date', date);

                if (checkError) {
                    throw checkError;
                }

                // Nếu ngày đã tồn tại, xoá dữ liệu cũ trước
                if (existingData && existingData.length > 0) {
                    const { error: deleteError } = await supabaseClient
                        .from('taichinh')
                        .delete()
                        .eq('user_id', userId)
                        .eq('date', date);

                    if (deleteError) {
                        throw deleteError;
                    }

                }

                // Thêm dữ liệu mới
                const { data, error } = await supabaseClient
                    .from('taichinh')
                    .insert(dataArray);

                if (error) {
                    throw error;
                }


                // Tiền nạp ghi riêng sau khi tài sản đã lưu xong. Để trống thì giữ số cũ của ngày này.
                const oldDeposit = (existingData || []).find(row => row.category === 'Deposit');
                const deposit = dataObj.deposit ?? (oldDeposit ? parseFloat(oldDeposit.amount) : 0);
                if (deposit !== 0) {
                    const { error: depositError } = await supabaseClient
                        .from('taichinh')
                        .insert([{ user_id: userId, date: date, category: 'Deposit', amount: deposit }]);
                    if (depositError) {
                        showError('Đã lưu tài sản nhưng CHƯA lưu được tiền nạp: ' + depositError.message);
                    }
                }

                // Tải lại dữ liệu để cập nhật UI
                await fetchAndDisplayData();

                return true;
            } catch (error) {
                console.error('Lỗi khi thêm dữ liệu:', error);
                showError('Lỗi khi thêm dữ liệu: ' + error.message);
                return false;
            }
        }

        // Xoá dữ liệu theo ngày
        async function deleteDataByDate(date) {
            try {
                if (!confirm(`Bạn có chắc chắn muốn xoá dữ liệu ngày ${date}?`)) {
                    return;
                }

                const { error } = await supabaseClient
                    .from('taichinh')
                    .delete()
                    .eq('user_id', userId)
                    .eq('date', date);

                if (error) {
                    throw error;
                }


                // Tải lại dữ liệu để cập nhật UI
                await fetchAndDisplayData();

                return true;
            } catch (error) {
                console.error('Lỗi khi xoá dữ liệu:', error);
                showError('Lỗi khi xoá dữ liệu: ' + error.message);
                return false;
            }
        }

        // Thiết lập form thêm dữ liệu
        function setupAddDataForm() {

            // Toggle hiển thị form
            const toggleFormBtn = document.getElementById('toggleFormBtn');
            const addDataForm = document.getElementById('addDataForm');

            if (toggleFormBtn && addDataForm) {

                // Khởi tạo trạng thái ban đầu của button
                toggleFormBtn.innerHTML = '<i class="bi bi-eye"></i> Hiện form';

                // Tránh thiết lập display: none nếu đã có lần click trước đó
                if (!toggleFormBtn.hasAttribute('data-initialized')) {
                    addDataForm.style.display = 'none';
                    toggleFormBtn.setAttribute('data-initialized', 'true');
                }

                // Remove any existing event listeners to avoid duplicates
                const newToggleBtn = toggleFormBtn.cloneNode(true);
                toggleFormBtn.parentNode.replaceChild(newToggleBtn, toggleFormBtn);

                // Add event listener to the new button
                newToggleBtn.addEventListener('click', function () {
                    const formDisplay = getComputedStyle(addDataForm).display;

                    if (formDisplay === 'none') {
                        addDataForm.style.display = 'block';
                        this.innerHTML = '<i class="bi bi-eye-slash"></i> Ẩn form';
                    } else {
                        addDataForm.style.display = 'none';
                        this.innerHTML = '<i class="bi bi-eye"></i> Hiện form';
                    }
                });

            } else {
                console.error('Toggle button or form not found:', {
                    toggleFormBtn: toggleFormBtn ? 'found' : 'not found',
                    addDataForm: addDataForm ? 'found' : 'not found'
                });
            }

            // Xử lý submit form
            const assetForm = document.getElementById('assetForm');
            const depositInput = document.getElementById('inputDeposit');
            if (assetForm) {
                assetForm.addEventListener('submit', async function (e) {
                    e.preventDefault();

                    // Thu thập dữ liệu từ form
                    const date = document.getElementById('inputDate').value;
                    const cash = parseFloat(document.getElementById('inputCash').value) || 0;
                    const savings = parseFloat(document.getElementById('inputSavings').value) || 0;
                    const bonds = parseFloat(document.getElementById('inputBonds').value) || 0;
                    const stocks = parseFloat(document.getElementById('inputStocks').value) || 0;
                    const capital = parseFloat(document.getElementById('inputCapital').value) || 0;
                    const gold = parseFloat(document.getElementById('inputGold').value) || 0;
                    const insurance = parseFloat(document.getElementById('inputInsurance').value) || 0;

                    // Kiểm tra dữ liệu hợp lệ
                    if (!date) {
                        showError('Vui lòng chọn ngày!');
                        return;
                    }

                    // Tạo đối tượng dữ liệu
                    const dataObj = {
                        date,
                        cash,
                        savings,
                        bonds,
                        stocks,
                        capital,
                        gold,
                        insurance,
                        deposit: depositInput.value === '' ? null : Number(depositInput.value)
                    };

                    // Thêm dữ liệu vào database
                    const success = await addData(dataObj);

                    if (success) {
                        // Hiển thị thông báo thành công
                        const successDiv = document.createElement('div');
                        successDiv.className = 'alert alert-success alert-dismissible fade show';
                        successDiv.innerHTML = `
                            <strong>Thành công!</strong> Đã thêm dữ liệu mới cho ngày ${date}.
                            <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
                        `;
                        document.querySelector('.container-fluid').insertBefore(successDiv, document.querySelector('.row'));

                        // Reset form
                        assetForm.reset();
                        // Đặt lại ngày hiện tại
                        document.getElementById('inputDate').valueAsDate = new Date();
                    }
                });

                // Chọn ngày đã có dữ liệu thì điền lại số cũ để sửa
                document.getElementById('inputDate').addEventListener('change', function () {
                    const item = processedData.find(d => d.date === this.value);
                    depositInput.value = item && item.deposit ? item.deposit : '';
                    if (!item) return;
                    const fields = { Cash: 'cash', Savings: 'savings', Bonds: 'bonds', Stocks: 'stocks', Capital: 'capital', Gold: 'gold', Insurance: 'insurance' };
                    for (const [suffix, key] of Object.entries(fields)) {
                        document.getElementById('input' + suffix).value = item[key];
                    }
                });

                // Đặt ngày mặc định là ngày hiện tại
                document.getElementById('inputDate').valueAsDate = new Date();
            }
        }

        // Thiết lập nút xuất Excel
        function setupExportPdfButton() {
            const exportPdfBtn = document.getElementById('exportPdfBtn');
            if (exportPdfBtn) {
                exportPdfBtn.addEventListener('click', function () {
                    if (moneyHidden) {
                        showError('Hãy bấm "Hiện số tiền" trước khi xuất Excel.');
                        return;
                    }
                    try {
                        // Hiển thị loading state
                        const originalText = exportPdfBtn.innerHTML;
                        exportPdfBtn.innerHTML = '<i class="bi bi-hourglass-split"></i> Đang xuất Excel...';
                        exportPdfBtn.disabled = true;

                        // Lấy bảng dữ liệu
                        const table = document.getElementById('detailTable');

                        // Chuẩn bị dữ liệu cho Excel
                        const data = [];

                        // Thêm tiêu đề
                        const headers = [];
                        table.querySelectorAll('thead th').forEach(th => {
                            headers.push(th.textContent.trim());
                        });
                        // Bỏ cột thao tác
                        headers.pop();
                        data.push(headers);

                        // Thêm dữ liệu từ các hàng
                        table.querySelectorAll('tbody tr').forEach(tr => {
                            // Bỏ qua các hàng collapse
                            if (!tr.classList.contains('collapse')) {
                                const row = [];
                                // Lấy tất cả các ô ngoại trừ ô cuối (thao tác)
                                const cells = tr.querySelectorAll('td');
                                for (let i = 0; i < cells.length - 1; i++) {
                                    // Xử lý đặc biệt cho ô đầu tiên (ngày)
                                    if (i === 0) {
                                        const cell = cells[i];
                                        // Nếu có link collapse, lấy text từ thẻ a
                                        const link = cell.querySelector('a');
                                        if (link) {
                                            // Lấy nội dung không bao gồm icon
                                            const text = link.textContent.trim();
                                            row.push(text);
                                        } else {
                                            row.push(cell.textContent.trim());
                                        }
                                    } else {
                                        row.push(cells[i].textContent.trim());
                                    }
                                }
                                data.push(row);
                            }
                        });

                        // Tạo workbook mới
                        const wb = XLSX.utils.book_new();
                        const ws = XLSX.utils.aoa_to_sheet(data);

                        // Thêm worksheet vào workbook
                        XLSX.utils.book_append_sheet(wb, ws, "Thống Kê Chi Tiết");

                        // Tạo style cho các cột số liệu
                        const numberCols = [];
                        for (let i = 1; i < headers.length; i++) {
                            const cellRef = XLSX.utils.encode_cell({ r: 0, c: i });
                            numberCols.push(cellRef.replace(/\d+/, ''));
                        }

                        // Áp dụng style cho các cột số liệu
                        if (ws['!cols'] === undefined) ws['!cols'] = [];
                        numberCols.forEach(col => {
                            ws['!cols'].push({ wch: 15 }); // Độ rộng cột
                        });

                        // Xuất file Excel
                        XLSX.writeFile(wb, `thong-ke-chi-tiet-${new Date().toISOString().split('T')[0]}.xlsx`);

                        // Khôi phục trạng thái nút
                        exportPdfBtn.innerHTML = originalText;
                        exportPdfBtn.disabled = false;

                        // Hiển thị thông báo thành công
                        showSuccess('Đã xuất Excel thành công!');
                    } catch (error) {
                        console.error('Lỗi khi xuất Excel:', error);
                        showError('Có lỗi xảy ra khi xuất Excel. Vui lòng thử lại.');

                        // Khôi phục trạng thái nút
                        exportPdfBtn.innerHTML = originalText;
                        exportPdfBtn.disabled = false;
                    }
                });
            }
        }

        // Hàm showSuccess để hiển thị thông báo thành công
        function showSuccess(message) {
            const successDiv = document.createElement('div');
            successDiv.className = 'alert alert-success alert-dismissible fade show';
            successDiv.innerHTML = `
                <strong>Thành công!</strong> ${message}
                <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
            `;
            document.querySelector('.container-fluid').insertBefore(successDiv, document.querySelector('.row'));
        }

        // Fetch and display data
        async function fetchAndDisplayData() {
            try {
                // Check if we're online
                if (!navigator.onLine) {
                    showError('Không có kết nối internet. Vui lòng kiểm tra kết nối và thử lại.');
                    return;
                }

                // Check connection
                const canConnect = await checkSupabaseConnection();
                if (!canConnect) {
                    showError('Không thể kết nối đến máy chủ Supabase. Vui lòng kiểm tra kết nối internet hoặc thử lại sau.');
                    return;
                }

                // Try to get data from the taichinh table for the signed-in user
                const { data, error } = await supabaseClient
                    .from('taichinh')
                    .select('*')
                    .eq('user_id', userId)
                    .order('date', { ascending: false });

                if (error) {
                    console.error('Data fetch error:', error);
                    throw error;
                }

                if (data && data.length > 0) {
                    // Lưu dữ liệu gốc
                    rawData = data;


                    // Group data by date
                    const groupedByDate = {};

                    data.forEach(item => {
                        const dateStr = item.date;
                        if (!groupedByDate[dateStr]) {
                            groupedByDate[dateStr] = {
                                date: dateStr,
                                cash: 0,
                                savings: 0,
                                bonds: 0,
                                stocks: 0,
                                capital: 0,
                                gold: 0,
                                insurance: 0,
                                deposit: 0
                            };
                        }

                        // Map categories from database to our application's properties
                        switch (item.category) {
                            case 'Cash':
                                groupedByDate[dateStr].cash = parseFloat(item.amount);
                                break;
                            case 'Saving':
                                groupedByDate[dateStr].savings = parseFloat(item.amount);
                                break;
                            case 'Bond Fund':
                                groupedByDate[dateStr].bonds = parseFloat(item.amount);
                                break;
                            case 'Security':
                                groupedByDate[dateStr].stocks = parseFloat(item.amount);
                                break;
                            case 'Capital':
                                groupedByDate[dateStr].capital = parseFloat(item.amount);
                                break;
                            case 'Gold':
                                groupedByDate[dateStr].gold = parseFloat(item.amount);
                                break;
                            case 'Insurance':
                                groupedByDate[dateStr].insurance = parseFloat(item.amount);
                                break;
                            case 'Deposit':
                                groupedByDate[dateStr].deposit = parseFloat(item.amount);
                                break;
                            default:
                        }
                    });

                    // Convert grouped data to array and sort by date (newest first)
                    processedData = Object.values(groupedByDate).sort((a, b) => {
                        return new Date(b.date) - new Date(a.date);
                    });

                    if (processedData.length > 0) {

                        // Cập nhật summary và donut/waterfall cho dữ liệu mới nhất (dữ liệu đang chọn - index 0)
                        updateSummary(processedData[0]);
                        renderYearlyTable();
                        renderGoal();
                        createAllocationChart(processedData[0]);

                        // Set up time range filtering and apply initial filter
                        // Lưu ý: setupTimeRangeListener() sẽ gọi filterDataByTimeRange() cho giá trị mặc định của select (VD: 3 tháng)
                        // filterDataByTimeRange() sẽ tạo Growth, Structure, Trend charts với mảng dữ liệu đã lọc
                        // Hàm này tự động kích hoạt lọc lần đầu nên chúng ta không cần gọi trực tiếp filterDataByTimeRange ở đây nữa.
                        setupTimeRangeListener();

                        // Removed setupAddDataForm() from here to avoid duplicate calls

                        // Show success message
                        const successDiv = document.createElement('div');
                        successDiv.className = 'alert alert-success alert-dismissible fade show';
                        successDiv.innerHTML = `
                            <strong>Data loaded successfully!</strong> Showing ${processedData.length} dates.
                            <button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>
                        `;
                        document.querySelector('.container-fluid').insertBefore(successDiv, document.querySelector('.row'));
                    } else {
                        showError('Không có dữ liệu để hiển thị sau khi xử lý.');
                    }
                } else {
                    showError('Không có dữ liệu để hiển thị.');
                }
            } catch (error) {
                console.error('Error fetching data:', error);
                if (error.message && error.message.includes('Failed to fetch')) {
                    showError('Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối internet và thử lại.');
                } else {
                    showError('Có lỗi xảy ra khi tải dữ liệu: ' + error.message);
                }
            }
        }

        // Listen for online/offline events
        window.addEventListener('online', () => {
            fetchAndDisplayData();
        });

        window.addEventListener('offline', () => {
            showError('Mất kết nối internet. Vui lòng kiểm tra kết nối và thử lại.');
        });

        // Event listener 'resize' lôi toàn bộ data vào filterDataByTimeRange đã bị gỡ bỏ vì gây giật và giảm hiệu năng.
        // Charts sẽ chỉ dùng resizeCharts() gọi .resize() bên dưới.

        // Debounce function để tránh gọi quá nhiều lần
        function debounce(func, wait) {
            let timeout;
            return function () {
                const context = this;
                const args = arguments;
                clearTimeout(timeout);
                timeout = setTimeout(() => func.apply(context, args), wait);
            };
        }

        // Chức năng resize chart (sửa lỗi)
        function resizeCharts() {
            // Sử dụng timeout để đảm bảo DOM đã được cập nhật
            setTimeout(() => {
                if (charts.trend) charts.trend.resize();
                if (charts.allocation) charts.allocation.resize();

                // Mới thêm cho tab Analytics
                if (charts.growth) charts.growth.resize();
                if (charts.structure) charts.structure.resize();
                if (charts.variance) charts.variance.resize();
                if (charts.liquidity) charts.liquidity.resize();
            }, 100);
        }

        // Điều chỉnh kích thước biểu đồ khi cửa sổ thay đổi
        window.addEventListener('resize', debounce(resizeCharts, 250));

        // Initial load
        fetchAndDisplayData();

        // Setup done.
    }
});
