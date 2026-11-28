document.addEventListener('DOMContentLoaded', () => {
    // Initialize Supabase client
    const supabaseClient = supabase.createClient(
        window.APP_CONFIG.supabaseUrl,
        window.APP_CONFIG.supabaseAnonKey
    );

    // Check if user is already authenticated
    checkAuth();

    // Login form submission
    const loginForm = document.getElementById('loginForm');
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const email = document.getElementById('emailInput').value;
        const password = document.getElementById('passwordInput').value;
        
        try {
            // Show loading state
            const submitButton = loginForm.querySelector('button[type="submit"]');
            const originalText = submitButton.innerHTML;
            submitButton.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span> Đang đăng nhập...';
            submitButton.disabled = true;
            
            // Clear previous error
            hideError();
            
            // Sign in with Supabase
            const { data, error } = await supabaseClient.auth.signInWithPassword({
                email: email,
                password: password
            });
            
            if (error) {
                showError(translateAuthError(error.message));
                submitButton.innerHTML = originalText;
                submitButton.disabled = false;
            } else {
                // Successful login
                window.location.href = 'index.html';
            }
        } catch (err) {
            showError('Lỗi đăng nhập: ' + err.message);
            submitButton.innerHTML = originalText;
            submitButton.disabled = false;
        }
    });

    // Function to check if user is already authenticated
    async function checkAuth() {
        const { data: { session } } = await supabaseClient.auth.getSession();
        
        if (session) {
            // User is already logged in, redirect to main page
            window.location.href = 'index.html';
        }
    }

    // Helper function to show error message
    function showError(message) {
        const errorElement = document.getElementById('errorMessage');
        const errorText = document.getElementById('errorText');
        errorText.textContent = message;
        errorElement.style.display = 'block';
    }

    // Helper function to hide error message
    function hideError() {
        const errorElement = document.getElementById('errorMessage');
        errorElement.style.display = 'none';
    }

    // Helper function to translate common auth errors to Vietnamese
    function translateAuthError(errorMessage) {
        if (errorMessage.includes('Invalid login credentials')) {
            return 'Email hoặc mật khẩu không đúng';
        } else if (errorMessage.includes('Email not confirmed')) {
            return 'Email chưa được xác nhận';
        } else if (errorMessage.includes('rate limit')) {
            return 'Quá nhiều lần đăng nhập thất bại. Vui lòng thử lại sau';
        } else {
            return 'Lỗi đăng nhập: ' + errorMessage;
        }
    }
}); 