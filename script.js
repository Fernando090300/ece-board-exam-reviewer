/** 
 * ECE Board Exam Reviewer - Premium Logic
 * Focus on smooth UI transitions and rigorous assessment mechanics.
 */

// --- Firebase Configuration & Initialization ---
const firebaseConfig = {
    apiKey: "AIzaSyB1ybnjCPChzSQZgp3NApDY09rGEa5BCOA",
    authDomain: "mcq-studio.firebaseapp.com",
    projectId: "mcq-studio",
    storageBucket: "mcq-studio.firebasestorage.app",
    messagingSenderId: "924558525067",
    appId: "1:924558525067:web:62a2809cb2f9f5a0c6ca8e",
    measurementId: "G-SFXDJ52PL5"
};

// Initialize Firebase
let db = null;
let firebaseAuth = null;

try {
    const firebaseApp = firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    firebaseAuth = firebase.auth();
    console.log('Firebase initialized successfully');
} catch (error) {
    console.warn('Firebase initialization issue (will retry):', error);
    // Will retry when needed
}

// --- Notification System ---
function showNotification(message, type = 'success', duration = 3000) {
    const container = document.getElementById('sync-notification');
    if (!container) return;
    
    let icon = '✅';
    if (type === 'error') icon = '❌';
    if (type === 'loading') icon = '<span class="spinner"></span>';
    if (type === 'info') icon = 'ℹ️';
    
    const notification = document.createElement('div');
    notification.className = `sync-notification ${type}`;
    notification.innerHTML = `<span>${icon}</span><span>${message}</span>`;
    notification.style.animation = 'slideIn 0.3s ease-out';
    notification.style.marginBottom = '10px';
    
    container.appendChild(notification);
    
    // Auto-dismiss after duration (unless it's loading)
    if (type !== 'loading') {
        const timeoutId = setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease-out forwards';
            setTimeout(() => {
                if (notification.parentNode) {
                    notification.remove();
                }
            }, 300);
        }, duration);
        
        // Store timeout ID for manual clearing if needed
        notification.dataset.timeoutId = timeoutId;
    }
    
    return notification;
}

// Firestore database helper functions
async function getUserFromFirestore(userId) {
    try {
        const doc = await db.collection('users').doc(userId).get();
        return doc.exists ? doc.data() : null;
    } catch (error) {
        console.error('Error fetching user:', error);
        return null;
    }
}

async function saveUserToFirestore(userId, userData) {
    try {
        if (!db) return;
        await db.collection('users').doc(userId).set(userData, { merge: true });
    } catch (error) {
        if (error.code === 'permission-denied') {
            console.warn('Firebase write permission denied. Using localStorage only.');
        } else {
            console.warn('Firebase save failed, localStorage persists data:', error.message);
        }
    }
}

async function getUserDataFromFirestore(userId) {
    try {
        const doc = await db.collection('examData').doc(userId).get();
        return doc.exists ? doc.data() : null;
    } catch (error) {
        console.error('Error fetching user data:', error);
        return null;
    }
}

async function saveUserDataToFirestore(userId, data) {
    try {
        if (!db) {
            console.log('⚠️ Firebase not initialized, skipping cloud sync');
            return;
        }
        const totalCourses = Object.values(data).reduce((sum, s) => sum + (s.courses?.length || 0), 0);
        const totalQuestions = Object.values(data).reduce((sum, s) => sum + (s.courses?.reduce((cs, c) => cs + (c.questions?.length || 0), 0) || 0), 0);
        
        console.log('☁️ Syncing exam data to Firebase...', { 
            userId: userId, 
            dataSize: JSON.stringify(data).length + ' bytes',
            subjects: Object.keys(data),
            totalCourses: totalCourses,
            totalQuestions: totalQuestions
        });
        await db.collection('examData').doc(userId).set(data, { merge: true });
        console.log('✅ Firebase sync successful! Data written to examData/' + userId);
        showNotification('Data synced to cloud', 'success', 2000);
    } catch (error) {
        if (error.code === 'permission-denied') {
            console.error('🔒 Firebase write permission denied for examData collection!', error.message);
            console.error('Check your Firestore security rules. User:', userId);
            showNotification('❌ Cloud permission denied - check Firestore rules', 'error', 3000);
        } else {
            console.error('Firebase save failed:', error.code, error.message);
            showNotification('⚠️ Cloud sync failed - using local storage', 'error', 3000);
        }
    }
}

async function getUserMetricsFromFirestore(userId) {
    try {
        const doc = await db.collection('metrics').doc(userId).get();
        return doc.exists ? doc.data() : null;
    } catch (error) {
        console.error('Error fetching metrics:', error);
        return null;
    }
}

async function saveUserMetricsToFirestore(userId, metrics) {
    try {
        if (!db) return;
        await db.collection('metrics').doc(userId).set(metrics, { merge: true });
    } catch (error) {
        if (error.code === 'permission-denied') {
            console.warn('Firebase write permission denied. Using localStorage only.');
        } else {
            console.warn('Firebase save failed, localStorage persists data:', error.message);
        }
    }
}

async function getUserHistoryFromFirestore(userId) {
    try {
        const doc = await db.collection('examHistory').doc(userId).get();
        return doc.exists ? doc.data().history || [] : [];
    } catch (error) {
        console.error('Error fetching history:', error);
        return [];
    }
}

async function saveUserHistoryToFirestore(userId, history) {
    try {
        if (!db) return;
        await db.collection('examHistory').doc(userId).set({ history }, { merge: true });
    } catch (error) {
        if (error.code === 'permission-denied') {
            console.warn('Firebase write permission denied. Using localStorage only.');
        } else {
            console.warn('Firebase save failed, localStorage persists data:', error.message);
        }
    }
}

// --- Hybrid Storage Wrappers (Local + Firebase) ---

async function saveExamData(data) {
    const key = getUserDataKey();
    // Save to localStorage FIRST (synchronously, immediately)
    localStorage.setItem(key, JSON.stringify(data));
    console.log(`💾 Saved to localStorage (${key})`, data);
    
    // Then try to sync to Firebase (asynchronously, non-blocking)
    if (currentUser && db) {
        console.log('📡 Attempting Firebase sync...', {
            userId: currentUser.id,
            dataSize: JSON.stringify(data).length + ' bytes',
            hasExamData: !!data,
            collectionPath: 'examData'
        });
        try {
            await saveUserDataToFirestore(currentUser.id, data);
            console.log('✅ Firebase sync completed successfully for user:', currentUser.id);
        } catch (error) {
            console.warn('Firebase save failed, using localStorage:', error);
        }
    } else {
        if (!currentUser) {
            console.log('👤 Not logged in (guest mode) - data saved locally only');
        }
        if (!db) {
            console.log('🔌 Firebase not initialized - data saved locally only');
        }
    }
}

async function saveMetrics(metrics) {
    const key = getUserMetricsKey();
    // Save to localStorage FIRST (synchronously, immediately)
    localStorage.setItem(key, JSON.stringify(metrics));
    
    // Then try to sync to Firebase (asynchronously, non-blocking)
    if (currentUser && db) {
        try {
            await saveUserMetricsToFirestore(currentUser.id, metrics);
        } catch (error) {
            console.warn('Firebase save failed, using localStorage:', error);
        }
    }
}

async function saveExamHistory(history) {
    const key = getUserHistoryKey();
    // Save to localStorage FIRST (synchronously, immediately)
    localStorage.setItem(key, JSON.stringify(history));
    
    // Then try to sync to Firebase (asynchronously, non-blocking)
    if (currentUser && db) {
        try {
            await saveUserHistoryToFirestore(currentUser.id, history);
        } catch (error) {
            console.warn('Firebase save failed, using localStorage:', error);
        }
    }
}

// Theme and Session Sync Functions
async function saveThemeToFirebase(theme) {
    if (currentUser && db) {
        try {
            await db.collection('userPrefs').doc(currentUser.id).set({ theme }, { merge: true });
        } catch (error) {
            console.warn('Cannot sync theme to Firebase (using localStorage):', error.message);
        }
    }
}

async function loadThemeFromFirebase() {
    if (!currentUser || !db) return null;
    try {
        const doc = await db.collection('userPrefs').doc(currentUser.id).get();
        if (doc.exists && doc.data().theme) {
            return doc.data().theme;
        }
        return null;
    } catch (error) {
        console.warn('Cannot load theme from Firebase (using localStorage):', error.message);
        return null;
    }
}

async function loadExamDataFromFirebase(userId) {
    if (!db) return null;
    try {
        console.log('📥 Loading exam data from Firebase for user:', userId);
        const doc = await db.collection('examData').doc(userId).get();
        if (doc.exists) {
            console.log('✅ Exam data found in Firebase!');
            return doc.data();
        } else {
            console.log('ℹ️ No exam data in Firebase (new user)');
            return null;
        }
    } catch (error) {
        console.warn('Cannot load from Firebase (using localStorage):', error.message);
        showNotification('⚠️ Could not load from cloud - using local data', 'error', 3000);
        return null;
    }
}

async function loadExamHistoryFromFirebase(userId) {
    if (!db) return null;
    try {
        console.log('📥 Loading exam history from Firebase for user:', userId);
        const doc = await db.collection('examHistory').doc(userId).get();
        if (doc.exists && doc.data().history) {
            console.log('✅ Exam history found in Firebase!', { count: doc.data().history.length });
            return doc.data().history;
        } else {
            console.log('ℹ️ No exam history in Firebase (new user)');
            return null;
        }
    } catch (error) {
        console.warn('Cannot load exam history from Firebase (using localStorage):', error.message);
        return null;
    }
}

async function saveSessionToFirebase(userId, name, email) {
    if (db) {
        try {
            await db.collection('userSessions').doc(userId).set({
                id: userId,
                name: name,
                email: email,
                lastLogin: new Date().toISOString()
            }, { merge: true });
        } catch (error) {
            console.warn('Cannot sync session to Firebase (using localStorage):', error.message);
        }
    }
}

// --- Multi-User Authentication System ---

// Simple hash function for passwords (not production-grade, for demo purposes)
function simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = ((hash << 5) - hash) + char;
        hash = hash & hash; // Convert to 32bit integer
    }
    return Math.abs(hash).toString(16);
}

// Achievements configuration
const ACHIEVEMENTS = {
    'first_exam': { name: 'First Steps', description: 'Complete your first exam', icon: '🎯', points: 10 },
    'ten_exams': { name: 'Dedicated', description: 'Complete 10 exams', icon: '⚡', points: 50 },
    'fifty_exams': { name: 'Master', description: 'Complete 50 exams', icon: '🏆', points: 200 },
    'perfect_score': { name: 'Perfection', description: 'Score 100%', icon: '💯', points: 100 },
    'seventy_avg': { name: 'Board Ready', description: 'Achieve 70% average', icon: '✅', points: 150 },
    'daily_streak_7': { name: 'Week Warrior', description: '7 day study streak', icon: '🔥', points: 75 },
    'all_subjects_70': { name: 'Balanced Expert', description: 'Score 70%+ in all subjects', icon: '🎓', points: 250 }
};

// User management
let currentUser = null;
let currentUserProfile = null; // In-memory cache of current user's profile from Firestore
let allUsers = JSON.parse(localStorage.getItem('eceUsers')) || {};

// Admin system
let isAdmin = false;
const ADMIN_EMAIL = 'fernandojoselbailon@iskolarngbayan.pup.edu.ph'; // Your admin email - update as needed

// Load current user from session
function loadCurrentUser() {
    const sessionUser = JSON.parse(localStorage.getItem('eceCurrentSession'));
    if (sessionUser) {
        currentUser = sessionUser;
        
        // Check if this user is an admin (case-insensitive)
        isAdmin = (sessionUser.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
        console.log(`🔐 Admin status on load: ${isAdmin ? '✅ IS ADMIN' : '❌ Regular user'}`);
        console.log(`📧 User email: ${sessionUser.email}`);
        console.log(`🔑 Admin email: ${ADMIN_EMAIL}`);
        
        // Try to load profile from Firestore/localStorage as fallback
        if (db && firebaseAuth) {
            getUserFromFirestore(sessionUser.id)
                .then(data => {
                    if (data) {
                        currentUserProfile = data;
                    }
                })
                .catch(err => console.warn('Failed to load profile:', err));
        }
        updateUIAfterLogin();
        return true;
    }
    return false;
}

function saveCurrentSession(userId, name, email) {
    currentUser = { id: userId, name: name, email: email };
    localStorage.setItem('eceCurrentSession', JSON.stringify(currentUser));
    updateUIAfterLogin();
}

function getUserDataKey() {
    return currentUser ? `eceUser_${currentUser.id}` : 'premiumEceDB';
}

function getUserMetricsKey() {
    return currentUser ? `eceMetrics_${currentUser.id}` : 'premiumMetrics';
}

function getUserHistoryKey() {
    return currentUser ? `eceHistory_${currentUser.id}` : 'premiumExamHistory';
}

// Ensure data isolation per user
function ensureUserDataStructure() {
    if (!currentUser) return;
    
    const userDataKey = getUserDataKey();
    const userMetricsKey = getUserMetricsKey();
    const userHistoryKey = getUserHistoryKey();
    
    if (!localStorage.getItem(userDataKey)) {
        const initialDB = {
            "Mathematics": { courses: [] },
            "Electronics": { courses: [] },
            "GEAS": { courses: [] },
            "EST": { courses: [] }
        };
        localStorage.setItem(userDataKey, JSON.stringify(initialDB));
    }
    
    if (!localStorage.getItem(userMetricsKey)) {
        localStorage.setItem(userMetricsKey, JSON.stringify({ iterations: 0, aggregateScore: 0 }));
    }
    
    if (!localStorage.getItem(userHistoryKey)) {
        localStorage.setItem(userHistoryKey, JSON.stringify([]));
    }
}

// Guard function - ensure user is logged in before operations
function requireLogin(operation = 'access this feature') {
    if (!currentUser) {
        alert(`⚠️ Login Required\n\nYou must log in to ${operation}. Your data will not be saved in guest mode.`);
        authModal.classList.remove('hidden');
        loginForm.classList.remove('hidden');
        registerForm.classList.add('hidden');
        return false;
    }
    return true;
}

// Auth UI handlers
const authToggleBtn = document.getElementById('auth-toggle-btn');
const authModal = document.getElementById('auth-modal');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const switchToRegisterBtn = document.getElementById('switch-to-register-btn');
const switchToLoginBtn = document.getElementById('switch-to-login-btn');
const closeAuthModalBtn = document.getElementById('close-auth-modal-btn');
const loginSubmitBtn = document.getElementById('login-submit-btn');
const registerSubmitBtn = document.getElementById('register-submit-btn');
const loginEmailInput = document.getElementById('login-email');
const loginPasswordInput = document.getElementById('login-password');
const registerNameInput = document.getElementById('register-name');
const registerEmailInput = document.getElementById('register-email');
const registerPasswordInput = document.getElementById('register-password');
const registerConfirmPasswordInput = document.getElementById('register-confirm-password');
const loginErrorDiv = document.getElementById('login-error');
const registerErrorDiv = document.getElementById('register-error');

// User menu handlers
const userProfileDropdown = document.getElementById('user-profile-dropdown');
const userMenuBtn = document.getElementById('user-menu-btn');
const userMenuDropdown = document.getElementById('user-menu-dropdown');
const profileBtn = document.getElementById('profile-btn');
const achievementsBtn = document.getElementById('achievements-btn');
const settingsBtn = document.getElementById('settings-btn');
const logoutBtn = document.getElementById('logout-btn');

// Auth event listeners
authToggleBtn.addEventListener('click', () => {
    authModal.classList.remove('hidden');
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
});

switchToRegisterBtn.addEventListener('click', () => {
    loginForm.classList.add('hidden');
    registerForm.classList.remove('hidden');
    loginErrorDiv.style.display = 'none';
    registerErrorDiv.style.display = 'none';
});

switchToLoginBtn.addEventListener('click', () => {
    registerForm.classList.add('hidden');
    loginForm.classList.remove('hidden');
    loginErrorDiv.style.display = 'none';
    registerErrorDiv.style.display = 'none';
});

closeAuthModalBtn.addEventListener('click', () => {
    authModal.classList.add('hidden');
});

loginSubmitBtn.addEventListener('click', handleLogin);
registerSubmitBtn.addEventListener('click', handleRegister);

loginEmailInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleLogin();
});

loginPasswordInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleLogin();
});

registerPasswordInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleRegister();
});

registerConfirmPasswordInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') handleRegister();
});
function handleLogin() {
    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;
    
    loginErrorDiv.style.display = 'none';
    
    if (!email || !password) {
        showLoginError('Please fill in all fields');
        return;
    }
    
    if (!firebaseAuth) {
        showLoginError('Firebase not initialized. Please refresh the page.');
        return;
    }
    
    // Use Firebase Authentication
    firebaseAuth.signInWithEmailAndPassword(email, password)
        .then(async (userCredential) => {
            const firebaseUser = userCredential.user;
            
            // Load user data from Firestore
            const userData = await getUserFromFirestore(firebaseUser.uid);
            
            if (userData) {
                currentUser = { id: firebaseUser.uid, name: userData.name, email: firebaseUser.email };
                currentUserProfile = userData; // Cache user profile
                
                // Check if user is admin (case-insensitive)
                isAdmin = (firebaseUser.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
                console.log(`🔐 Admin status: ${isAdmin ? '✅ IS ADMIN' : '❌ Regular user'}`);
                console.log(`📧 User email: ${firebaseUser.email}, Admin email: ${ADMIN_EMAIL}`);
                
                // Update admin status in Firebase for this user
                if (isAdmin) {
                    console.log('💾 Admin user detected - updating isAdmin flag in Firebase');
                    try {
                        await db.collection('users').doc(firebaseUser.uid).update({ isAdmin: true });
                        console.log('✅ Admin flag saved to Firebase');
                    } catch (error) {
                        console.warn('Could not update admin flag in Firebase:', error);
                    }
                }
                
                localStorage.setItem('eceCurrentSession', JSON.stringify(currentUser));
                
                // Save session to Firebase
                await saveSessionToFirebase(firebaseUser.uid, userData.name, firebaseUser.email);
                
                // Load exam data from Firebase and save to localStorage
                showNotification('📥 Loading your exam data...', 'loading');
                const firebaseExamData = await loadExamDataFromFirebase(firebaseUser.uid);
                if (firebaseExamData) {
                    const userDataKey = `eceUser_${firebaseUser.uid}`;
                    localStorage.setItem(userDataKey, JSON.stringify(firebaseExamData));
                    console.log('✅ Exam data synced to localStorage:', userDataKey);
                    showNotification('Exam data loaded from cloud', 'success', 2000);
                } else {
                    console.log('ℹ️ No previous exam data in cloud (fresh account)');
                }
                
                // Load exam history (results) from Firebase
                const firebaseHistory = await loadExamHistoryFromFirebase(firebaseUser.uid);
                if (firebaseHistory) {
                    const historyKey = `eceHistory_${firebaseUser.uid}`;
                    localStorage.setItem(historyKey, JSON.stringify(firebaseHistory));
                    console.log('✅ Exam history synced to localStorage:', historyKey);
                }
                
                // Load theme from Firebase
                const cloudTheme = await loadThemeFromFirebase();
                if (cloudTheme) {
                    htmlEl.setAttribute('data-theme', cloudTheme);
                    localStorage.setItem('premiumTheme', cloudTheme);
                    updateThemeIcons(cloudTheme);
                }
                
                updateUIAfterLogin();
                authModal.classList.add('hidden');
                loginEmailInput.value = '';
                loginPasswordInput.value = '';
                location.reload();
            } else {
                showLoginError('User data not found');
            }
        })
        .catch((error) => {
            console.error('Login error:', error);
            if (error.code === 'auth/user-not-found') {
                showLoginError('Email not found');
            } else if (error.code === 'auth/wrong-password') {
                showLoginError('Incorrect password');
            } else {
                showLoginError(error.message);
            }
        });
}

function handleRegister() {
    const name = registerNameInput.value.trim();
    const email = registerEmailInput.value.trim();
    const password = registerPasswordInput.value;
    const confirmPassword = registerConfirmPasswordInput.value;
    
    registerErrorDiv.style.display = 'none';
    
    if (!name || !email || !password || !confirmPassword) {
        showRegisterError('Please fill in all fields');
        return;
    }
    
    if (password.length < 6) {
        showRegisterError('Password must be at least 6 characters');
        return;
    }
    
    if (password !== confirmPassword) {
        showRegisterError('Passwords do not match');
        return;
    }
    
    if (!firebaseAuth) {
        showRegisterError('Firebase not initialized. Please refresh the page.');
        return;
    }
    
    // Use Firebase Authentication
    firebaseAuth.createUserWithEmailAndPassword(email, password)
        .then(async (userCredential) => {
            const firebaseUser = userCredential.user;
            
            // Check if this is the admin account (case-insensitive)
            const adminStatus = (email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
            
            // Save user data to Firestore
            const userData = {
                id: firebaseUser.uid,
                name: name,
                email: email,
                isAdmin: adminStatus,  // Save admin status to Firebase
                createdAt: new Date().toISOString(),
                preferences: {
                    focusArea: 'balanced',
                    difficulty: 'mixed',
                    dailyGoal: 60
                },
                achievements: [],
                stats: {
                    totalExams: 0,
                    lastExamDate: null,
                    streakDays: 0
                }
            };
            
            console.log(`🔐 Saving user to Firebase with isAdmin: ${adminStatus}`);
            await saveUserToFirestore(firebaseUser.uid, userData);
            
            // Initialize exam data structure in Firestore
            const examData = {
                "Mathematics": { courses: [] },
                "Electronics": { courses: [] },
                "GEAS": { courses: [] },
                "EST": { courses: [] }
            };
            await saveUserDataToFirestore(firebaseUser.uid, examData);
            
            // Initialize metrics
            await saveUserMetricsToFirestore(firebaseUser.uid, { iterations: 0, aggregateScore: 0 });
            
            // Initialize history
            await saveUserHistoryToFirestore(firebaseUser.uid, []);
            
            // Auto-login the new user
            currentUser = { id: firebaseUser.uid, name: name, email: email };
            currentUserProfile = userData; // Cache user profile
            
            // Check if this is the admin account (case-insensitive)
            isAdmin = (email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase();
            console.log(`🔐 Admin status on registration: ${isAdmin ? '✅ IS ADMIN' : '❌ Regular user'}`);
            console.log(`📧 Registered email: ${email}, Admin email: ${ADMIN_EMAIL}`);
            
            // Update user profile with admin status after registration
            currentUserProfile = userData;  // Cache user profile
            
            localStorage.setItem('eceCurrentSession', JSON.stringify(currentUser));
            
            // Save session to Firebase
            await saveSessionToFirebase(firebaseUser.uid, name, email);
            
            // Load exam data from Firebase (will be empty for new users)
            const firebaseExamData = await loadExamDataFromFirebase(firebaseUser.uid);
            if (firebaseExamData) {
                const userDataKey = `eceUser_${firebaseUser.uid}`;
                localStorage.setItem(userDataKey, JSON.stringify(firebaseExamData));
                console.log('✅ Exam data synced to localStorage:', userDataKey);
            }
            
            // Load exam history from Firebase (will be empty for new users)
            const firebaseHistory = await loadExamHistoryFromFirebase(firebaseUser.uid);
            if (firebaseHistory) {
                const historyKey = `eceHistory_${firebaseUser.uid}`;
                localStorage.setItem(historyKey, JSON.stringify(firebaseHistory));
                console.log('✅ Exam history synced to localStorage:', historyKey);
            }
            
            updateUIAfterLogin();
            authModal.classList.add('hidden');
            registerNameInput.value = '';
            registerEmailInput.value = '';
            registerPasswordInput.value = '';
            registerConfirmPasswordInput.value = '';
            location.reload();
        })
        .catch((error) => {
            if (error.code === 'auth/email-already-in-use') {
                showRegisterError('Email already registered');
            } else if (error.code === 'auth/weak-password') {
                showRegisterError('Password is too weak');
            } else {
                showRegisterError(error.message);
            }
        });
}

function showLoginError(message) {
    loginErrorDiv.textContent = message;
    loginErrorDiv.style.display = 'block';
}

function showRegisterError(message) {
    registerErrorDiv.textContent = message;
    registerErrorDiv.style.display = 'block';
}

function updateUIAfterLogin() {
    const authStatus = document.getElementById('auth-status');
    const authStatusText = document.getElementById('auth-status-text');
    
    authStatus.style.display = 'none';
    userProfileDropdown.classList.remove('hidden');
    
    document.getElementById('user-avatar-letter').textContent = currentUser.name.charAt(0).toUpperCase();
    document.getElementById('user-short-name').textContent = currentUser.name.split(' ')[0];
    document.getElementById('user-menu-name').textContent = currentUser.name;
    document.getElementById('user-menu-email').textContent = currentUser.email;
    
    // Show admin nav item if user is admin
    const adminNavItem = document.getElementById('admin-nav-item');
    if (adminNavItem) {
        adminNavItem.style.display = isAdmin ? 'block' : 'none';
    }
    
    updateHeroButtons();
    updateGuestBanner();
}

function updateUIAfterLogout() {
    const authStatus = document.getElementById('auth-status');
    userProfileDropdown.classList.add('hidden');
    authStatus.style.display = 'flex';
    updateHeroButtons();
    updateGuestBanner();
}

// User menu toggle
userMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    userMenuDropdown.classList.toggle('hidden');
});

document.addEventListener('click', (e) => {
    if (!userMenuBtn.contains(e.target) && !userMenuDropdown.contains(e.target)) {
        userMenuDropdown.classList.add('hidden');
    }
});

// Menu items
profileBtn.addEventListener('click', () => {
    userMenuDropdown.classList.add('hidden');
    const profileLink = document.querySelector('.nav-item-link[data-target="profile"]');
    profileLink.click();
});

achievementsBtn.addEventListener('click', () => {
    userMenuDropdown.classList.add('hidden');
    const profileLink = document.querySelector('.nav-item-link[data-target="profile"]');
    profileLink.click();
    // Scroll to achievements section
    setTimeout(() => {
        document.querySelector('[id="achievements-grid"]')?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
});

settingsBtn.addEventListener('click', () => {
    userMenuDropdown.classList.add('hidden');
    const profileLink = document.querySelector('.nav-item-link[data-target="profile"]');
    profileLink.click();
    // Scroll to settings section
    setTimeout(() => {
        document.querySelector('[id="profile-focus-area"]')?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
});

logoutBtn.addEventListener('click', () => {
    localStorage.removeItem('eceCurrentSession');
    currentUser = null;
    currentUserProfile = null;
    if (firebaseAuth) {
        firebaseAuth.signOut().catch(err => console.warn('Logout error:', err));
    }
    userMenuDropdown.classList.add('hidden');
    updateUIAfterLogout();
    // Reset to home page
    const homeLink = document.querySelector('.nav-item-link[data-target="home"]');
    homeLink.click();
    location.reload();
});

// Hero button handlers
const heroStartExamBtn = document.getElementById('hero-start-exam-btn');
const heroLoginBtn = document.getElementById('hero-login-btn');

function updateHeroButtons() {
    if (!heroStartExamBtn || !heroLoginBtn) return; // Guard if elements don't exist
    
    if (currentUser) {
        heroStartExamBtn.style.display = 'block';
        heroLoginBtn.style.display = 'none';
        heroStartExamBtn.onclick = () => {
            document.querySelector('.nav-item-link[data-target="quiz"]').click();
        };
    } else {
        heroStartExamBtn.style.display = 'none';
        heroLoginBtn.style.display = 'block';
        heroLoginBtn.onclick = () => {
            authModal.classList.remove('hidden');
            loginForm.classList.remove('hidden');
            registerForm.classList.add('hidden');
        };
    }
}

// Guest Mode Banner Management
const guestModeBanner = document.getElementById('guest-mode-banner');
const guestModeMinimized = document.getElementById('guest-mode-minimized');
const bannerLoginBtn = document.getElementById('banner-login-btn');
const bannerMinimizeBtn = document.getElementById('banner-minimize-btn');
let bannerDismissTimeout = null;

function updateGuestBanner() {
    if (!currentUser) {
        // Show the guest banner popup
        guestModeBanner.style.display = 'block';
        guestModeMinimized.style.display = 'none';
        
        // Clear any existing timeout
        if (bannerDismissTimeout) {
            clearTimeout(bannerDismissTimeout);
        }
        
        // Auto-minimize after 10 seconds
        bannerDismissTimeout = setTimeout(() => {
            minimizeGuestBanner();
        }, 10000);
    } else {
        guestModeBanner.style.display = 'none';
        guestModeMinimized.style.display = 'none';
        if (bannerDismissTimeout) {
            clearTimeout(bannerDismissTimeout);
        }
    }
}

function minimizeGuestBanner() {
    guestModeBanner.classList.add('minimizing');
    setTimeout(() => {
        guestModeBanner.style.display = 'none';
        guestModeBanner.classList.remove('minimizing');
        guestModeMinimized.style.display = 'flex';
    }, 300);
}

function expandGuestBanner() {
    guestModeMinimized.style.display = 'none';
    guestModeBanner.style.display = 'block';
    guestModeBanner.classList.remove('minimizing');
    
    // Clear existing timeout and set new one
    if (bannerDismissTimeout) {
        clearTimeout(bannerDismissTimeout);
    }
    bannerDismissTimeout = setTimeout(() => {
        minimizeGuestBanner();
    }, 10000);
}

bannerLoginBtn.addEventListener('click', () => {
    authModal.classList.remove('hidden');
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
});

bannerMinimizeBtn.addEventListener('click', () => {
    minimizeGuestBanner();
    if (bannerDismissTimeout) {
        clearTimeout(bannerDismissTimeout);
    }
});

guestModeMinimized.addEventListener('click', () => {
    expandGuestBanner();
});

updateGuestBanner();

// --- SPA Dashboard Navigation ---
const navLinks = document.querySelectorAll('.nav-item-link');
const pageSections = document.querySelectorAll('.page-section');

navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
        // Only prevent default if it's not a generic "#" to bypass url jumping
        e.preventDefault();
        
        const targetId = link.getAttribute('data-target');
        
        // Sync active class on dock links only (don't impact internal buttons like hero)
        document.querySelectorAll('.dock-links .nav-item-link').forEach(l => l.classList.remove('active'));
        
        // If they click the Logo or Hero Button, we still update the dock correct link
        const targetNavs = document.querySelectorAll(`.dock-links .nav-item-link[data-target="${targetId}"]`);
        if(targetNavs.length > 0) targetNavs.forEach(l => l.classList.add('active'));

        // Toggle active page
        pageSections.forEach(section => section.classList.remove('active'));
        const targetPage = document.getElementById(targetId);
        
        if (targetPage) {
            targetPage.classList.add('active');
            window.scrollTo({ top: 0, behavior: 'instant' });
            
            // Render content when navigating to specific pages
            if (targetId === 'profile' && currentUser && currentUserProfile) {
                renderProfilePage();
            } else if (targetId === 'analytics' && currentUser) {
                renderAnalytics();
                renderPerformanceTrends();
                initializeTrendFilters();
            } else if (targetId === 'admin' && isAdmin) {
                renderAdminDashboard();
            }
        }
    });
});


// --- Theme Toggle Logic ---
const themeToggle = document.getElementById('theme-toggle');
const htmlEl = document.documentElement;
const sunIcon = document.getElementById('sun-icon');
const moonIcon = document.getElementById('moon-icon');

const themes = ['dark', 'light', 'dark-orange', 'light-orange'];
const savedTheme = localStorage.getItem('premiumTheme') || 'dark';
htmlEl.setAttribute('data-theme', savedTheme);
updateThemeIcons(savedTheme);

themeToggle.addEventListener('click', () => {
    const currentTheme = htmlEl.getAttribute('data-theme');
    let currentIndex = themes.indexOf(currentTheme);
    let newTheme = themes[(currentIndex + 1) % themes.length];
    
    htmlEl.setAttribute('data-theme', newTheme);
    localStorage.setItem('premiumTheme', newTheme);
    saveThemeToFirebase(newTheme); // Also save to Firebase
    updateThemeIcons(newTheme);
});

function updateThemeIcons(theme) {
    if (theme.includes('dark')) {
        sunIcon.classList.remove('hidden');
        moonIcon.classList.add('hidden');
    } else {
        sunIcon.classList.add('hidden');
        moonIcon.classList.remove('hidden');
    }
}


// --- Local CMS (Course & Question Manager) Logic ---

const INITIAL_DB = {
    "Mathematics": { courses: [] },
    "Electronics": { courses: [] },
    "GEAS": { courses: [] },
    "EST": { courses: [] }
};

let eceDB = JSON.parse(localStorage.getItem(getUserDataKey()));
if (!eceDB) {
    eceDB = INITIAL_DB;
    // Preload a default course just to show functionality if empty
    eceDB["Mathematics"].courses.push({
        id: "c_" + Date.now(),
        title: "Calculus 101 Quick-start",
        questions: [
            {
                id: "q_" + Date.now() + "_default",
                question: "Calculate the total equivalent capacitance of three 10μF capacitors connected in series.",
                options: ["30 μF", "3.33 μF", "10 μF", "0.3 μF"],
                correct: 1, subject: "Mathematics"
            }
        ]
    });
    saveExamData(eceDB);
} else {
    // Ensure all questions have IDs (for backward compatibility with old data)
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            for (const question of course.questions || []) {
                if (!question.id) {
                    question.id = "q_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
                }
            }
        }
    }
}

let activeSubject = null;
let activeCourseId = null;

// DOM Elements
const subjectsLanding = document.getElementById('subjects-landing');
const moduleStudio = document.getElementById('module-studio');
const courseStudio = document.getElementById('course-studio');

const subjectCards = document.querySelectorAll('.subject-card');
const backToSubjectsBtn = document.getElementById('back-to-subjects');
const createCourseBtn = document.getElementById('create-course-btn');
const coursesList = document.getElementById('courses-list');
const coursesEmpty = document.getElementById('courses-empty');
const studioModuleTitle = document.getElementById('studio-module-title');

const courseModal = document.getElementById('course-modal');
const courseNameInput = document.getElementById('course-name-input');
const saveCourseBtn = document.getElementById('save-course-btn');
const cancelCourseBtn = document.getElementById('cancel-course-btn');

const editCourseModal = document.getElementById('edit-course-modal');
const editCourseInput = document.getElementById('edit-course-input');
const saveEditCourseBtn = document.getElementById('save-edit-course-btn');
const cancelEditCourseBtn = document.getElementById('cancel-edit-course-btn');

const deleteCourseModal = document.getElementById('delete-course-modal');
const deleteCourseName = document.getElementById('delete-course-name');
const confirmDeleteCourseBtn = document.getElementById('confirm-delete-course-btn');
const cancelDeleteCourseBtn = document.getElementById('cancel-delete-course-btn');

const backToModuleBtn = document.getElementById('back-to-module');
const studioCourseTitle = document.getElementById('studio-course-title');
const questionsView = document.getElementById('questions-view');
const bulkImportView = document.getElementById('bulk-import-view');
const tabQuestions = document.getElementById('tab-questions');
const tabBulkImport = document.getElementById('tab-bulk-import');
const questionsListContainer = document.getElementById('questions-list');
const bulkImportText = document.getElementById('bulk-import-text');
const processImportBtn = document.getElementById('process-import-btn');
const importStatus = document.getElementById('import-status');
const selectAllBtn = document.getElementById('select-all-btn');
const deleteSelectedBtn = document.getElementById('delete-selected-btn');

// Lessons Studio DOM Elements
const lessonsStudio = document.getElementById('lessons-studio');
const backToSubjectsLessonsBtn = document.getElementById('back-to-subjects-lessons');
const studioLessonsTitle = document.getElementById('studio-lessons-title');
const createLessonBtn = document.getElementById('create-lesson-btn');
const lessonsList = document.getElementById('lessons-list');
const lessonsEmpty = document.getElementById('lessons-empty');
const lessonModal = document.getElementById('lesson-modal');
const lessonNameInput = document.getElementById('lesson-name-input');
const saveLessonBtn = document.getElementById('save-lesson-btn');
const cancelLessonBtn = document.getElementById('cancel-lesson-btn');
const pdfViewerModal = document.getElementById('pdf-viewer-modal');
const pdfViewerIframe = document.getElementById('pdf-viewer-iframe');
const pdfViewerTitle = document.getElementById('pdf-viewer-title');
const closePdfViewerBtn = document.getElementById('close-pdf-viewer');
const googleDriveModal = document.getElementById('google-drive-modal');
const googleDriveFileIdInput = document.getElementById('google-drive-file-id-input');
const googleDriveOkBtn = document.getElementById('google-drive-ok-btn');
const googleDriveCancelBtn = document.getElementById('google-drive-cancel-btn');

// Admin Lessons Manager Elements
const adminLessonsManager = document.getElementById('admin-lessons-manager');
const adminLessonsTitle = document.getElementById('admin-lessons-title');
const createAdminLessonBtn = document.getElementById('create-admin-lesson-btn');
const adminLessonsList = document.getElementById('admin-lessons-list');
const adminLessonsEmpty = document.getElementById('admin-lessons-empty');
const backToSubjectsAdminLessonsBtn = document.getElementById('back-to-subjects-admin-lessons');

// 1. Navigation Flow within Studio
// Removed old subject card click listener - now only Questions/Lessons buttons are clickable
document.querySelectorAll('.subject-questions-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        activeSubject = btn.getAttribute('data-subject');
        studioModuleTitle.textContent = activeSubject + " Module Studio";
        subjectsLanding.classList.add('hidden');
        moduleStudio.classList.remove('hidden');
        renderCourses();
    });
});

document.querySelectorAll('.subject-lessons-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const subject = btn.getAttribute('data-subject');
        openLessonsStudio(subject);
    });
});

backToSubjectsBtn.addEventListener('click', () => {
    moduleStudio.classList.add('hidden');
    subjectsLanding.classList.remove('hidden');
    activeSubject = null;
});

backToModuleBtn.addEventListener('click', () => {
    courseStudio.classList.add('hidden');
    moduleStudio.classList.remove('hidden');
    activeCourseId = null;
    renderCourses(); // Re-render to update question counts
});

// 2. Course Management
createCourseBtn.addEventListener('click', () => {
    courseNameInput.value = ''; // Reset input
    courseModal.classList.remove('hidden');
    setTimeout(() => courseNameInput.focus(), 100);
});

cancelCourseBtn.addEventListener('click', () => {
    courseModal.classList.add('hidden');
});

saveCourseBtn.addEventListener('click', async () => {
    const title = courseNameInput.value;
    if (title && title.trim().length > 0) {
        console.log('📝 Adding new course:', { subject: activeSubject, title: title.trim(), loggedIn: !!currentUser, userId: currentUser?.id });
        const newCourse = {
            id: "c_" + Date.now(),
            title: title.trim(),
            questions: []
        };
        eceDB[activeSubject].courses.push(newCourse);
        console.log('📋 Course added to eceDB, now saving...', { activeSubject, courseCount: eceDB[activeSubject].courses.length });
        
        try {
            await saveDB();
            console.log('✅ Course save completed successfully');
            renderCourses();
            courseModal.classList.add('hidden');
        } catch (error) {
            console.error('❌ Course save failed:', error);
            showNotification('❌ Failed to save course', 'error', 3000);
        }
    }
});

// Edit Course Modal Handlers
cancelEditCourseBtn.addEventListener('click', () => {
    editCourseModal.classList.add('hidden');
    editingCourse = null;
});

saveEditCourseBtn.addEventListener('click', () => {
    const newName = editCourseInput.value.trim();
    if (newName.length > 0 && editingCourse) {
        editingCourse.title = newName;
        console.log('📝 Course renamed to:', newName);
        saveDB();
        renderCourses();
        editCourseModal.classList.add('hidden');
        editingCourse = null;
        showNotification(`Course renamed to "${newName}"`, 'success', 2000);
    }
});

// Allow Enter key to trigger save
editCourseInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') saveEditCourseBtn.click();
});

// Delete Course Modal Handlers
cancelDeleteCourseBtn.addEventListener('click', () => {
    deleteCourseModal.classList.add('hidden');
    deletingCourse = null;
});

confirmDeleteCourseBtn.addEventListener('click', () => {
    if (deletingCourse) {
        const courseIndex = eceDB[activeSubject].courses.findIndex(c => c.id === deletingCourse.id);
        if (courseIndex > -1) {
            const courseName = deletingCourse.title;
            eceDB[activeSubject].courses.splice(courseIndex, 1);
            console.log('🗑️ Course deleted:', courseName);
            saveDB();
            renderCourses();
            deleteCourseModal.classList.add('hidden');
            deletingCourse = null;
            showNotification(`"${courseName}" deleted`, 'success', 2000);
        }
    }
});

// Allow Enter key to trigger save
courseNameInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') saveCourseBtn.click();
});

function renderCourses() {
    coursesList.innerHTML = '';
    const courses = eceDB[activeSubject].courses;

    if (courses.length === 0) {
        coursesEmpty.classList.remove('hidden');
    } else {
        coursesEmpty.classList.add('hidden');
        
        // Separate courses into user's own and admin courses
        const userCourses = courses.filter(c => !c.isAdmin);
        const adminCourses = courses.filter(c => c.isAdmin);
        
        // Create main container with two columns
        const mainContainer = document.createElement('div');
        mainContainer.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 3rem; width: 100%; max-width: 100%; align-items: start;';
        
        // Helper function to render course card
        const renderCourseCard = (course, isAdminCourse = false) => {
            const card = document.createElement('div');
            card.className = 'course-card';
            card.style.cssText = `
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                align-items: flex-start;
                padding: 1.5rem;
                min-height: 220px;
                height: 100%;
                background: var(--card-bg);
                border: 2px solid var(--border);
                border-radius: 15px;
                cursor: pointer;
                transition: all 0.3s ease;
                position: relative;
            `;
            
            card.onmouseenter = () => {
                card.style.borderColor = isAdminCourse ? 'var(--accent)' : 'var(--primary)';
                card.style.transform = 'translateY(-2px)';
                card.style.boxShadow = `0 8px 16px rgba(${isAdminCourse ? '255,165,0' : '100,150,255'},0.2)`;
            };
            
            card.onmouseleave = () => {
                card.style.borderColor = 'var(--border)';
                card.style.transform = 'translateY(0)';
                card.style.boxShadow = 'none';
            };
            
            // Header section with title
            const headerDiv = document.createElement('div');
            headerDiv.style.cssText = 'width: 100%; margin-bottom: 1rem;';
            
            const titleDiv = document.createElement('h4');
            titleDiv.textContent = course.title;
            titleDiv.style.cssText = 'font-size: 1.3rem; font-weight: 700; color: var(--text-main); margin: 0; word-break: break-word; line-height: 1.2;';
            headerDiv.appendChild(titleDiv);
            
            // Question count badge
            const badgeDiv = document.createElement('div');
            badgeDiv.style.cssText = `
                display: inline-block;
                margin-top: 0.75rem;
                padding: 0.5rem 1rem;
                background: ${isAdminCourse ? 'rgba(120,120,120,0.2)' : 'rgba(100,150,255,0.15)'};
                color: ${isAdminCourse ? 'var(--accent)' : 'var(--primary)'};
                border-radius: 0.75rem;
                font-size: 0.9rem;
                font-weight: 700;
            `;
            badgeDiv.textContent = `${course.questions.length} Question${course.questions.length !== 1 ? 's' : ''}`;
            headerDiv.appendChild(badgeDiv);
            
            card.appendChild(headerDiv);
            
            // Spacer
            const spacer = document.createElement('div');
            spacer.style.flex = '1';
            card.appendChild(spacer);
            
            // Action buttons
            const actionDiv = document.createElement('div');
            actionDiv.style.cssText = 'display: flex; gap: 0.8rem; width: 100%;';
            
            // Only show edit/delete buttons for user's own courses
            if (!isAdminCourse) {
                const editBtn = document.createElement('button');
                editBtn.innerHTML = '✏️ Edit';
                editBtn.style.cssText = `
                    flex: 1;
                    padding: 0.6rem 1rem;
                    background: var(--primary);
                    color: white;
                    border: none;
                    border-radius: var(--radius);
                    cursor: pointer;
                    font-weight: 700;
                    font-size: 0.9rem;
                    transition: all 0.2s;
                `;
                editBtn.onmouseover = () => editBtn.style.opacity = '0.85';
                editBtn.onmouseout = () => editBtn.style.opacity = '1';
                editBtn.onclick = (e) => {
                    e.stopPropagation();
                    editCourseName(course);
                };
                
                const deleteBtn = document.createElement('button');
                deleteBtn.innerHTML = '🗑️ Delete';
                deleteBtn.style.cssText = `
                    flex: 1;
                    padding: 0.6rem 1rem;
                    background: var(--error);
                    color: white;
                    border: none;
                    border-radius: var(--radius);
                    cursor: pointer;
                    font-weight: 700;
                    font-size: 0.9rem;
                    transition: all 0.2s;
                `;
                deleteBtn.onmouseover = () => deleteBtn.style.opacity = '0.85';
                deleteBtn.onmouseout = () => deleteBtn.style.opacity = '1';
                deleteBtn.onclick = (e) => {
                    e.stopPropagation();
                    deleteCourse(course);
                };
                
                actionDiv.appendChild(editBtn);
                actionDiv.appendChild(deleteBtn);
            } else {
                const openBtn = document.createElement('button');
                openBtn.innerHTML = '📖 Open';
                openBtn.style.cssText = `
                    width: 100%;
                    padding: 0.6rem 1rem;
                    background: var(--accent);
                    color: white;
                    border: none;
                    border-radius: var(--radius);
                    cursor: pointer;
                    font-weight: 700;
                    font-size: 0.9rem;
                    transition: all 0.2s;
                `;
                openBtn.onmouseover = () => openBtn.style.opacity = '0.85';
                openBtn.onmouseout = () => openBtn.style.opacity = '1';
                openBtn.onclick = (e) => {
                    e.stopPropagation();
                    openCourseStudio(course);
                };
                actionDiv.appendChild(openBtn);
            }
            
            card.appendChild(actionDiv);
            
            // Click anywhere on card to open
            card.addEventListener('click', (e) => {
                if (!e.target.closest('button')) {
                    openCourseStudio(course);
                }
            });
            
            return card;
        };
        
        // LEFT COLUMN: User Courses
        const leftColumn = document.createElement('div');
        
        const userHeader = document.createElement('h3');
        userHeader.textContent = '📚 Your Courses';
        userHeader.style.cssText = 'font-size: 1.1rem; font-weight: 700; color: var(--text-main); margin-bottom: 1.5rem; text-transform: uppercase; letter-spacing: 0.5px;';
        leftColumn.appendChild(userHeader);
        
        const userCoursesContainer = document.createElement('div');
        userCoursesContainer.style.cssText = 'display: grid; grid-template-columns: 1fr; gap: 2rem; align-items: stretch;';
        
        if (userCourses.length > 0) {
            userCourses.forEach(course => {
                userCoursesContainer.appendChild(renderCourseCard(course, false));
            });
        } else {
            const empty = document.createElement('p');
            empty.textContent = '📝 No courses yet. Create one to get started!';
            empty.style.cssText = 'color: var(--text-muted); font-size: 0.95rem; padding: 2rem 1rem; text-align: center; background: var(--card-bg); border-radius: var(--radius); border: 2px dashed var(--border);';
            userCoursesContainer.appendChild(empty);
        }
        
        leftColumn.appendChild(userCoursesContainer);
        mainContainer.appendChild(leftColumn);
        
        // RIGHT COLUMN: Admin Courses
        const rightColumn = document.createElement('div');
        
        const adminHeader = document.createElement('h3');
        adminHeader.textContent = '🎓 Assigned Courses';
        adminHeader.style.cssText = 'font-size: 1.1rem; font-weight: 700; color: var(--accent); margin-bottom: 1.5rem; text-transform: uppercase; letter-spacing: 0.5px;';
        rightColumn.appendChild(adminHeader);
        
        const adminCoursesContainer = document.createElement('div');
        adminCoursesContainer.style.cssText = 'display: grid; grid-template-columns: 1fr; gap: 2rem; align-items: stretch;';
        
        if (adminCourses.length > 0) {
            adminCourses.forEach(course => {
                const card = renderCourseCard(course, true);
                adminCoursesContainer.appendChild(card);
            });
        } else {
            const empty = document.createElement('p');
            empty.textContent = '🎯 No assigned courses yet.';
            empty.style.cssText = 'color: var(--text-muted); font-size: 0.95rem; padding: 2rem 1rem; text-align: center; background: var(--card-bg); border-radius: var(--radius); border: 2px dashed var(--border);';
            adminCoursesContainer.appendChild(empty);
        }
        
        rightColumn.appendChild(adminCoursesContainer);
        mainContainer.appendChild(rightColumn);
        
        coursesList.appendChild(mainContainer);
    }
}

// 3. Question Management / Course Studio
function openCourseStudio(course) {
    console.log('📖 Opening course studio for:', course.title, course);
    
    if (!course || !course.id) {
        console.error('❌ Invalid course object:', course);
        showNotification('Error: Could not open course', 'error');
        return;
    }
    
    activeCourseId = course.id;
    
    // Find DOM elements
    const moduleStudioEl = document.getElementById('module-studio');
    const courseStudioEl = document.getElementById('course-studio');
    const studioCourseTitle = document.getElementById('studio-course-title');
    
    if (!moduleStudioEl || !courseStudioEl || !studioCourseTitle) {
        console.error('❌ Course studio DOM elements not found', { moduleStudioEl, courseStudioEl, studioCourseTitle });
        showNotification('Error: Course studio interface not loaded', 'error');
        return;
    }
    
    studioCourseTitle.textContent = course.title;
    
    moduleStudioEl.classList.add('hidden');
    courseStudioEl.classList.remove('hidden');
    
    // Default to Questions view
    switchToQuestionsTab();
    renderQuestions(course);
}

let editingCourse = null; // Track which course is being edited

function editCourseName(course) {
    editingCourse = course;
    editCourseInput.value = course.title;
    editCourseModal.classList.remove('hidden');
    setTimeout(() => editCourseInput.focus(), 100);
}

let deletingCourse = null; // Track which course is being deleted

function deleteCourse(course) {
    deletingCourse = course;
    deleteCourseName.textContent = course.title;
    deleteCourseModal.classList.remove('hidden');
}

function openLessons(course) {
    // This is the old function from course cards - keeping for reference
    console.log('Course object lessons (not used):', course);
}

// ========== LESSONS STUDIO SECTION ==========

function openLessonsStudio(subject) {
    console.log('📚 Opening lessons studio for:', subject);
    activeSubject = subject;
    
    subjectsLanding.classList.add('hidden');
    
    // If admin, show admin lessons manager; if user, show regular lessons studio
    if (isAdmin) {
        adminLessonsTitle.textContent = subject + ' - Admin Lessons Manager';
        lessonsStudio.classList.add('hidden');
        adminLessonsManager.classList.remove('hidden');
        renderAdminLessons(subject);
    } else {
        studioLessonsTitle.textContent = subject + ' - Lessons';
        adminLessonsManager.classList.add('hidden');
        lessonsStudio.classList.remove('hidden');
        renderLessons(subject);
    }
}

function renderAdminLessons(subject) {
    adminLessonsList.innerHTML = '';
    
    // Get admin lessons from Firebase examData
    if (currentUser && db) {
        const adminId = currentUser.id;
        db.collection('examData').doc(adminId).get().then(doc => {
            if (doc.exists) {
                const adminData = doc.data();
                
                if (adminData[subject] && adminData[subject].lessons) {
                    const adminLessons = adminData[subject].lessons;
                    
                    if (adminLessons.length === 0) {
                        adminLessonsEmpty.classList.remove('hidden');
                        return;
                    }
                    
                    adminLessonsEmpty.classList.add('hidden');
                    
                    const mainContainer = document.createElement('div');
                    mainContainer.style.cssText = 'display: grid; grid-template-columns: 1fr; gap: 2rem;';
                    
                    adminLessons.forEach(lesson => {
                        mainContainer.appendChild(renderAdminLessonCard(lesson, subject));
                    });
                    
                    adminLessonsList.appendChild(mainContainer);
                } else {
                    adminLessonsEmpty.classList.remove('hidden');
                }
            }
        }).catch(error => {
            console.error('❌ Error loading admin lessons:', error);
            adminLessonsEmpty.classList.remove('hidden');
        });
    } else {
        adminLessonsEmpty.classList.remove('hidden');
    }
}

function renderAdminLessonCard(lesson, subject) {
    const card = document.createElement('div');
    card.style.cssText = `
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        align-items: flex-start;
        padding: 1.5rem;
        min-height: 220px;
        height: 100%;
        background: var(--card-bg);
        border: 2px solid var(--border);
        border-radius: 15px;
        cursor: pointer;
        transition: all 0.3s ease;
        position: relative;
    `;
    
    card.onmouseenter = () => {
        card.style.borderColor = 'var(--accent)';
        card.style.transform = 'translateY(-2px)';
        card.style.boxShadow = '0 8px 16px rgba(255,165,0,0.2)';
    };
    
    card.onmouseleave = () => {
        card.style.borderColor = 'var(--border)';
        card.style.transform = 'translateY(0)';
        card.style.boxShadow = 'none';
    };
    
    // Header with title and badge
    const headerDiv = document.createElement('div');
    headerDiv.style.cssText = 'width: 100%; margin-bottom: 1rem;';
    
    const titleDiv = document.createElement('h4');
    titleDiv.textContent = lesson.title || 'Untitled';
    titleDiv.style.cssText = 'font-size: 1.3rem; font-weight: 700; color: var(--text-main); margin: 0; word-break: break-word; line-height: 1.2;';
    headerDiv.appendChild(titleDiv);
    
    // PDF status badge
    const badgeDiv = document.createElement('div');
    badgeDiv.style.cssText = `
        display: inline-block;
        padding: 0.5rem 1rem;
        background: rgba(120,120,120,0.2);
        color: var(--text-main);
        border-radius: 0.75rem;
        font-size: 0.85rem;
        font-weight: 700;
        margin-top: 0.75rem;
    `;
    badgeDiv.textContent = lesson.pdfUrl ? 'View PDF' : 'No PDF';
    headerDiv.appendChild(badgeDiv);
    card.appendChild(headerDiv);
    
    // Action buttons
    const actionDiv = document.createElement('div');
    actionDiv.style.cssText = 'display: flex; gap: 0.6rem; width: 100%;';
    
    const viewBtn = document.createElement('button');
    viewBtn.innerHTML = lesson.pdfUrl ? 'View PDF' : 'Upload PDF';
    viewBtn.style.cssText = `
        flex: 1;
        padding: 0.6rem 1rem;
        background: ${lesson.pdfUrl ? 'var(--primary)' : '#999'};
        color: white;
        border: none;
        border-radius: var(--radius);
        cursor: pointer;
        font-weight: 700;
        font-size: 0.9rem;
        transition: all 0.2s;
    `;
    viewBtn.onclick = (e) => {
        e.stopPropagation();
        if (lesson.pdfUrl) {
            viewPDF(lesson);
        } else {
            currentLessonForUpload = lesson;
            currentLessonSubject = subject;
            googleDriveFileIdInput.value = '';
            googleDriveModal.classList.remove('hidden');
        }
    };
    actionDiv.appendChild(viewBtn);
    
    const editBtn = document.createElement('button');
    editBtn.innerHTML = 'Edit';
    editBtn.style.cssText = `
        flex: 1;
        padding: 0.6rem 1rem;
        background: #666;
        color: white;
        border: none;
        border-radius: var(--radius);
        cursor: pointer;
        font-weight: 700;
        font-size: 0.9rem;
        transition: all 0.2s;
    `;
    editBtn.onclick = (e) => {
        e.stopPropagation();
        editAdminLessonName(lesson, subject);
    };
    actionDiv.appendChild(editBtn);
    
    const publishBtn = document.createElement('button');
    publishBtn.innerHTML = lesson.isPublished ? '✓' : '○';
    publishBtn.style.cssText = `
        flex: 1;
        padding: 0.6rem 1rem;
        background: ${lesson.isPublished ? '#28a745' : '#999'};
        color: white;
        border: none;
        border-radius: var(--radius);
        cursor: pointer;
        font-weight: 700;
        font-size: 0.9rem;
        transition: all 0.2s;
    `;
    publishBtn.title = lesson.isPublished ? 'Published - Click to hide from students' : 'Private - Click to publish';
    publishBtn.onclick = (e) => {
        e.stopPropagation();
        toggleLessonPublish(lesson, subject, publishBtn);
    };
    actionDiv.appendChild(publishBtn);
    
    const quizBtn = document.createElement('button');
    quizBtn.innerHTML = '📝 Create Quiz';
    quizBtn.style.cssText = `
        flex: 1;
        padding: 0.6rem 1rem;
        background: #007bff;
        color: white;
        border: none;
        border-radius: var(--radius);
        cursor: pointer;
        font-weight: 700;
        font-size: 0.9rem;
        transition: all 0.2s;
    `;
    quizBtn.onclick = (e) => {
        e.stopPropagation();
        createQuizForLesson(lesson, subject);
    };
    actionDiv.appendChild(quizBtn);
    
    // View Quiz button - only show if quiz exists
    if (lesson.quiz && lesson.quiz.length > 0) {
        const viewQuizBtn = document.createElement('button');
        viewQuizBtn.innerHTML = '👁️ View Quiz';
        viewQuizBtn.style.cssText = `
            flex: 1;
            padding: 0.6rem 1rem;
            background: #17a2b8;
            color: white;
            border: none;
            border-radius: var(--radius);
            cursor: pointer;
            font-weight: 700;
            font-size: 0.9rem;
            transition: all 0.2s;
        `;
        viewQuizBtn.onclick = (e) => {
            e.stopPropagation();
            viewAdminQuiz(lesson);
        };
        actionDiv.appendChild(viewQuizBtn);
        
        // Edit Quiz button
        const editQuizBtn = document.createElement('button');
        editQuizBtn.innerHTML = '✎ Edit Quiz';
        editQuizBtn.style.cssText = `
            flex: 1;
            padding: 0.6rem 1rem;
            background: #6f42c1;
            color: white;
            border: none;
            border-radius: var(--radius);
            cursor: pointer;
            font-weight: 700;
            font-size: 0.9rem;
            transition: all 0.2s;
        `;
        editQuizBtn.onclick = (e) => {
            e.stopPropagation();
            editAdminQuiz(lesson, subject);
        };
        actionDiv.appendChild(editQuizBtn);
    }
    
    const deleteBtn = document.createElement('button');
    deleteBtn.innerHTML = 'Delete';
    deleteBtn.style.cssText = `
        flex: 1;
        padding: 0.6rem 1rem;
        background: var(--error);
        color: white;
        border: none;
        border-radius: var(--radius);
        cursor: pointer;
        font-weight: 700;
        font-size: 0.9rem;
        transition: all 0.2s;
    `;
    deleteBtn.onclick = (e) => {
        e.stopPropagation();
        deleteAdminLesson(lesson, subject);
    };
    actionDiv.appendChild(deleteBtn);
    card.appendChild(actionDiv);
    
    return card;
}

function editAdminLessonName(lesson, subject) {
    editingLesson = lesson;
    editingLessonSubject = subject;
    lessonNameInput.value = lesson.title;
    lessonModal.classList.remove('hidden');
    setTimeout(() => lessonNameInput.focus(), 100);
}

function deleteAdminLesson(lesson, subject) {
    if (confirm(`Are you sure you want to delete "${lesson.title}"?`)) {
        db.collection('examData').doc(currentUser.id).update({
            [`${subject}.lessons`]: firebase.firestore.FieldValue.arrayRemove(lesson)
        }).then(() => {
            showNotification(`Lesson deleted`, 'success', 2000);
            renderAdminLessons(subject);
        }).catch(error => {
            showNotification('Failed to delete lesson', 'error', 2000);
            console.error('Delete error:', error);
        });
    }
}

function toggleLessonPublish(lesson, subject, buttonElement) {
    // Toggle the published status
    const newPublishedState = !lesson.isPublished;
    console.log('🔄 Toggling lesson publish:', lesson.title, 'from', lesson.isPublished, 'to', newPublishedState);
    
    // Update in Firebase - fetch, modify, and resave the entire lessons array
    db.collection('examData').doc(currentUser.id).get().then(doc => {
        if (doc.exists) {
            const adminData = doc.data();
            if (adminData[subject] && adminData[subject].lessons) {
                // Find the lesson by ID and update it
                const lessonIndex = adminData[subject].lessons.findIndex(l => l.id === lesson.id);
                if (lessonIndex !== -1) {
                    // Explicitly set as boolean
                    adminData[subject].lessons[lessonIndex].isPublished = Boolean(newPublishedState);
                    console.log('💾 Saving isPublished as:', adminData[subject].lessons[lessonIndex].isPublished, 'type:', typeof adminData[subject].lessons[lessonIndex].isPublished);
                    
                    // Save the entire lessons array back
                    db.collection('examData').doc(currentUser.id).update({
                        [`${subject}.lessons`]: adminData[subject].lessons
                    }).then(() => {
                        lesson.isPublished = Boolean(newPublishedState);
                        const status = newPublishedState ? 'Published - visible to students' : 'Private - hidden from students';
                        showNotification(`Lesson "${lesson.title}" is now ${status}`, 'success', 2000);
                        renderAdminLessons(subject);
                    }).catch(error => {
                        showNotification('Failed to update lesson visibility', 'error', 2000);
                        console.error('Publish toggle error:', error);
                    });
                }
            }
        }
    }).catch(error => {
        console.error('Error fetching lesson:', error);
        showNotification('Failed to update lesson', 'error', 2000);
    });
}

// Admin dashboard version - toggles by ID
function adminToggleLessonPublish(lessonId, subject) {
    db.collection('examData').doc(currentUser.id).get().then(doc => {
        if (doc.exists) {
            const adminData = doc.data();
            if (adminData[subject] && adminData[subject].lessons) {
                const lessonIndex = adminData[subject].lessons.findIndex(l => l.id === lessonId);
                if (lessonIndex !== -1) {
                    const lesson = adminData[subject].lessons[lessonIndex];
                    const newPublishedState = !lesson.isPublished;
                    // Explicitly set as boolean
                    lesson.isPublished = Boolean(newPublishedState);
                    
                    db.collection('examData').doc(currentUser.id).update({
                        [`${subject}.lessons`]: adminData[subject].lessons
                    }).then(() => {
                        const status = newPublishedState ? 'Published - visible to students' : 'Private - hidden from students';
                        showNotification(`Lesson "${lesson.title}" is now ${status}`, 'success', 2000);
                        renderAdminDashboard();
                    }).catch(error => {
                        showNotification('Failed to update lesson visibility', 'error', 2000);
                        console.error('Publish toggle error:', error);
                    });
                }
            }
        }
    }).catch(error => {
        console.error('Error fetching lesson:', error);
        showNotification('Failed to update lesson', 'error', 2000);
    });
}

// Admin dashboard version - deletes by ID
function adminDeleteLesson(lessonId, subject) {
    db.collection('examData').doc(currentUser.id).get().then(doc => {
        if (doc.exists) {
            const adminData = doc.data();
            if (adminData[subject] && adminData[subject].lessons) {
                const lesson = adminData[subject].lessons.find(l => l.id === lessonId);
                if (lesson && confirm(`Are you sure you want to delete "${lesson.title}"?`)) {
                    adminData[subject].lessons = adminData[subject].lessons.filter(l => l.id !== lessonId);
                    
                    db.collection('examData').doc(currentUser.id).update({
                        [`${subject}.lessons`]: adminData[subject].lessons
                    }).then(() => {
                        showNotification(`Lesson deleted`, 'success', 2000);
                        renderAdminDashboard();
                    }).catch(error => {
                        showNotification('Failed to delete lesson', 'error', 2000);
                        console.error('Delete error:', error);
                    });
                }
            }
        }
    }).catch(error => {
        console.error('Error fetching lesson:', error);
        showNotification('Failed to delete lesson', 'error', 2000);
    });
}

function renderLessons(subject) {
    // Initialize eceDB lessons if not exists
    if (!eceDB[subject].lessons) {
        eceDB[subject].lessons = [];
    }
    
    // Get accessible lessons (user + admin from Firebase)
    getAccessibleLessons(subject).then(lessons => {
        renderLessonsContent(subject, lessons);
    }).catch(error => {
        console.error('Error loading lessons:', error);
        renderLessonsContent(subject, eceDB[subject].lessons || []);
    });
}

async function getAccessibleLessons(subject) {
    // Start with user's own lessons
    let allLessons = JSON.parse(JSON.stringify(eceDB[subject].lessons || []));
    console.log('📚 Getting accessible lessons for subject:', subject);
    console.log('👤 User lessons count:', allLessons.length);
    
    // If logged in, also fetch admin's lessons from Firebase (only published ones)
    if (currentUser && db) {
        console.log('🔍 Looking for admin lessons...');
        try {
            const adminsSnapshot = await db.collection('users').where('isAdmin', '==', true).get();
            console.log('👨‍💼 Found', adminsSnapshot.docs.length, 'admin(s)');
            
            for (const adminDoc of adminsSnapshot.docs) {
                const adminId = adminDoc.id;
                console.log('📋 Checking admin ID:', adminId);
                
                const adminExamDataSnap = await db.collection('examData').doc(adminId).get();
                
                if (adminExamDataSnap.exists) {
                    const adminData = adminExamDataSnap.data();
                    console.log('📄 Admin data subjects:', Object.keys(adminData));
                    
                    // Get admin's PUBLISHED lessons for this subject
                    if (adminData[subject] && adminData[subject].lessons) {
                        console.log('📖 Found lessons array for subject:', subject, 'Count:', adminData[subject].lessons.length);
                        const adminLessons = adminData[subject].lessons.filter(lesson => {
                            // All lessons in admin's Firebase are admin lessons by definition
                            // Just check if published - handle both boolean true and string "true"
                            const isPublished = lesson.isPublished === true || lesson.isPublished === "true";
                            // Ensure isAdmin is set to true for display
                            if (isPublished && !lesson.isAdmin) {
                                lesson.isAdmin = true;
                            }
                            console.log(`  - Lesson "${lesson.title}": isPublished=${isPublished} (raw: ${lesson.isPublished}, type: ${typeof lesson.isPublished})`);
                            return isPublished;
                        });
                        console.log('✅ Published admin lessons:', adminLessons.length);
                        allLessons = allLessons.concat(adminLessons);
                    } else {
                        console.log('⚠️ No lessons found for subject:', subject);
                    }
                }
            }
        } catch (error) {
            console.warn('❌ Could not load admin lessons:', error);
        }
    } else {
        console.warn('⚠️ Not logged in or db not available');
    }
    
    console.log('📊 Total lessons to display:', allLessons.length);
    return allLessons;
}

function renderLessonsContent(subject, lessons) {
    console.log('📊 renderLessonsContent called with lessons:', lessons);
    console.log('  Lessons data:', lessons.map(l => ({ title: l.title, isAdmin: l.isAdmin, pdfUrl: l.pdfUrl })));
    
    lessonsList.innerHTML = '';
    
    
    if (lessons.length === 0) {
        lessonsEmpty.classList.remove('hidden');
    } else {
        lessonsEmpty.classList.add('hidden');
    }
    
    // Create two-column layout (user lessons vs admin lessons)
    const mainContainer = document.createElement('div');
    mainContainer.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 3rem; width: 100%; max-width: 100%; align-items: start;';
    
    // Helper function to render lesson card
    const renderLessonCard = (lesson, isAdminLesson = false) => {
        const card = document.createElement('div');
        card.className = 'lesson-card';
        card.style.cssText = `
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            align-items: flex-start;
            padding: 1.5rem;
            min-height: 220px;
            height: 100%;
            aspect-ratio: 3 / 1.2;
            background: var(--card-bg);
            border: 2px solid var(--border);
            border-radius: 15px;
            cursor: pointer;
            transition: all 0.3s ease;
            position: relative;
        `;
        
        card.onmouseenter = () => {
            card.style.borderColor = isAdminLesson ? 'var(--accent)' : 'var(--primary)';
            card.style.transform = 'translateY(-2px)';
            card.style.boxShadow = `0 8px 16px rgba(${isAdminLesson ? '255,165,0' : '100,150,255'},0.2)`;
        };
        
        card.onmouseleave = () => {
            card.style.borderColor = 'var(--border)';
            card.style.transform = 'translateY(0)';
            card.style.boxShadow = 'none';
        };
        
        // Header section with title
        const headerDiv = document.createElement('div');
        headerDiv.style.cssText = 'width: 100%; margin-bottom: 1rem;';
        
        const titleDiv = document.createElement('h4');
        titleDiv.textContent = lesson.title || 'Untitled Lesson';
        titleDiv.style.cssText = 'font-size: 1.3rem; font-weight: 700; color: var(--text-main); margin: 0; word-break: break-word; line-height: 1.2;';
        headerDiv.appendChild(titleDiv);
        
        // PDF status badge
        const badgeDiv = document.createElement('div');
        badgeDiv.style.cssText = `
            display: inline-block;
            padding: 0.5rem 1rem;
            background: rgba(120,120,120,0.2);
            color: var(--text-main);
            border-radius: 0.75rem;
            font-size: 0.85rem;
            font-weight: 700;
            margin-top: 0.75rem;
        `;
        badgeDiv.textContent = lesson.pdfUrl ? 'View PDF' : 'No PDF';
        headerDiv.appendChild(badgeDiv);
        
        card.appendChild(headerDiv);
        
        // Action buttons - Row 1
        const actionDiv1 = document.createElement('div');
        actionDiv1.style.cssText = 'display: flex; gap: 0.6rem; width: 100%;';
        
        // View/Delete PDF button
        const viewBtn = document.createElement('button');
        viewBtn.innerHTML = isAdminLesson ? 'View PDF' : 'Remove PDF';
        viewBtn.style.cssText = `
            flex: 1;
            padding: 0.6rem 1rem;
            background: ${isAdminLesson ? 'var(--accent)' : (lesson.pdfUrl ? 'var(--error)' : '#999')};
            color: white;
            border: none;
            border-radius: var(--radius);
            cursor: pointer;
            font-weight: 700;
            font-size: 0.9rem;
            transition: all 0.2s;
            opacity: ${isAdminLesson || lesson.pdfUrl ? '1' : '0.6'};
            pointer-events: ${isAdminLesson || lesson.pdfUrl ? 'auto' : 'none'};
        `;
        viewBtn.onmouseover = () => viewBtn.style.opacity = isAdminLesson || lesson.pdfUrl ? '0.85' : '0.6';
        viewBtn.onmouseout = () => viewBtn.style.opacity = isAdminLesson || lesson.pdfUrl ? '1' : '0.6';
        viewBtn.onclick = (e) => {
            e.stopPropagation();
            if (isAdminLesson) {
                // Admin lessons: View PDF
                if (lesson.pdfUrl) {
                    viewPDF(lesson);
                } else {
                    showNotification('No PDF available.', 'warning', 2000);
                }
            } else {
                // User lessons: Remove PDF
                if (lesson.pdfUrl) {
                    lesson.pdfUrl = null;
                    lesson.pdfName = null;
                    saveDB();
                    renderLessons(activeSubject);
                    showNotification('PDF removed.', 'success', 2000);
                } else {
                    showNotification('No PDF to remove.', 'warning', 2000);
                }
            }
        };
        actionDiv1.appendChild(viewBtn);
        
        // Take Quiz / Upload button
        const actionBtn = document.createElement('button');
        if (isAdminLesson) {
            actionBtn.innerHTML = '📝 Take Quiz';
            actionBtn.style.cssText = `
                flex: 1;
                padding: 0.6rem 1rem;
                background: #007bff;
                color: white;
                border: none;
                border-radius: var(--radius);
                cursor: pointer;
                font-weight: 700;
                font-size: 0.9rem;
                transition: all 0.2s;
            `;
        } else {
            actionBtn.innerHTML = 'Upload';
            actionBtn.style.cssText = `
                flex: 1;
                padding: 0.6rem 1rem;
                background: #666;
                color: white;
                border: none;
                border-radius: var(--radius);
                cursor: pointer;
                font-weight: 700;
                font-size: 0.9rem;
                transition: all 0.2s;
            `;
        }
        actionBtn.onmouseover = () => actionBtn.style.opacity = '0.85';
        actionBtn.onmouseout = () => actionBtn.style.opacity = '1';
        actionBtn.onclick = (e) => {
            e.stopPropagation();
            if (isAdminLesson) {
                takeQuizForLesson(lesson, subject);
            } else {
                uploadPDF(lesson);
            }
        };
        actionDiv1.appendChild(actionBtn);
        
        card.appendChild(actionDiv1);
        
        // Action buttons - Row 2 (for user lessons only)
        if (!isAdminLesson) {
            const actionDiv2 = document.createElement('div');
            actionDiv2.style.cssText = 'display: flex; gap: 0.6rem; width: 100%; margin-top: 0.6rem;';
            
            const editBtn = document.createElement('button');
            editBtn.innerHTML = 'Edit Name';
            editBtn.style.cssText = `
                flex: 1;
                padding: 0.6rem 1rem;
                background: #666;
                color: white;
                border: none;
                border-radius: var(--radius);
                cursor: pointer;
                font-weight: 700;
                font-size: 0.9rem;
                transition: all 0.2s;
            `;
            editBtn.onmouseover = () => editBtn.style.opacity = '0.85';
            editBtn.onmouseout = () => editBtn.style.opacity = '1';
            editBtn.onclick = (e) => {
                e.stopPropagation();
                editLessonName(lesson);
            };
            actionDiv2.appendChild(editBtn);
            
            const deleteBtn = document.createElement('button');
            deleteBtn.innerHTML = 'Delete';
            deleteBtn.style.cssText = `
                flex: 1;
                padding: 0.6rem 1rem;
                background: var(--error);
                color: white;
                border: none;
                border-radius: var(--radius);
                cursor: pointer;
                font-weight: 700;
                font-size: 0.9rem;
                transition: all 0.2s;
            `;
            deleteBtn.onmouseover = () => deleteBtn.style.opacity = '0.85';
            deleteBtn.onmouseout = () => deleteBtn.style.opacity = '1';
            deleteBtn.onclick = (e) => {
                e.stopPropagation();
                deleteLesson(lesson);
            };
            actionDiv2.appendChild(deleteBtn);
            
            card.appendChild(actionDiv2);
        }
        
        card.addEventListener('click', (e) => {
            if (!e.target.closest('button') && lesson.pdfUrl) {
                viewPDF(lesson);
            }
        });
        
        return card;
    };
    
    // Separate user and admin lessons
    const userLessons = lessons.filter(l => !l.isAdmin);
    const adminLessons = lessons.filter(l => l.isAdmin || l.isAdmin === undefined);
    
    // Ensure all admin lessons have isAdmin explicitly set
    adminLessons.forEach(lesson => {
        if (!lesson.isAdmin) {
            lesson.isAdmin = true;
        }
    });
    
    console.log('🎯 Separating lessons - User:', userLessons.length, 'Admin:', adminLessons.length);
    
    // Left column: User lessons
    const leftColumn = document.createElement('div');
    const userHeader = document.createElement('h3');
    userHeader.textContent = 'Your Lessons';
    userHeader.style.cssText = 'font-size: 1.1rem; font-weight: 700; color: var(--text-main); margin-bottom: 1.5rem;';
    leftColumn.appendChild(userHeader);
    
    const userContainer = document.createElement('div');
    userContainer.style.cssText = 'display: grid; grid-template-columns: 1fr; gap: 2rem; align-items: stretch;';
    userLessons.forEach(lesson => {
        userContainer.appendChild(renderLessonCard(lesson, false));
    });
    leftColumn.appendChild(userContainer);
    mainContainer.appendChild(leftColumn);
    
    // Right column: Admin lessons
    const rightColumn = document.createElement('div');
    const adminHeader = document.createElement('h3');
    adminHeader.textContent = 'Assigned Lessons';
    adminHeader.style.cssText = 'font-size: 1.1rem; font-weight: 700; color: var(--accent); margin-bottom: 1.5rem;';
    rightColumn.appendChild(adminHeader);
    
    const adminContainer = document.createElement('div');
    adminContainer.style.cssText = 'display: grid; grid-template-columns: 1fr; gap: 2rem; align-items: stretch;';
    adminLessons.forEach(lesson => {
        adminContainer.appendChild(renderLessonCard(lesson, true));
    });
    rightColumn.appendChild(adminContainer);
    mainContainer.appendChild(rightColumn);
    
    console.log('✅ lessonsList DOM exists:', !!lessonsList);
    console.log('✅ Appending mainContainer with', adminLessons.length, 'admin lessons and', userLessons.length, 'user lessons');
    lessonsList.appendChild(mainContainer);
}

let editingLesson = null;
let editingLessonSubject = null; // Track subject for admin lessons
let currentLessonSubject = null; // Track subject for PDF upload

function editLessonName(lesson) {
    editingLesson = lesson;
    lessonNameInput.value = lesson.title;
    lessonModal.classList.remove('hidden');
    setTimeout(() => lessonNameInput.focus(), 100);
}

function deleteLesson(lesson) {
    if (confirm(`Are you sure you want to delete "${lesson.title}"?`)) {
        const idx = eceDB[activeSubject].lessons.findIndex(l => l.id === lesson.id);
        if (idx > -1) {
            eceDB[activeSubject].lessons.splice(idx, 1);
            saveDB();
            renderLessons(activeSubject);
            showNotification('Lesson deleted', 'success', 2000);
        }
    }
}

function createQuizForLesson(lesson, subject) {
    console.log('📝 Creating quiz for lesson:', lesson.title);
    
    // Create quiz import modal if doesn't exist
    let quizImportModal = document.getElementById('lesson-quiz-import-modal');
    if (!quizImportModal) {
        quizImportModal = document.createElement('div');
        quizImportModal.id = 'lesson-quiz-import-modal';
        quizImportModal.style.cssText = `
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.5);
            z-index: 1000;
            align-items: center;
            justify-content: center;
            overflow-y: auto;
        `;
        quizImportModal.innerHTML = `
            <div style="background: var(--card-bg); border-radius: var(--radius-lg); padding: 2rem; max-width: 900px; max-height: 90vh; overflow-y: auto; border: 2px solid var(--border);">
                <h2 style="color: var(--text-main); margin-top: 0;">Create Quiz for "${lesson.title}"</h2>
                <p style="color: var(--text-muted);">Paste questions in bulk format (supports LaTeX):</p>
                <div style="background: var(--bg-color); padding: 1.5rem; border-radius: var(--radius); margin-bottom: 1.5rem; border: 1px solid var(--border); font-size: 0.85rem; color: var(--text-muted);">
                    <p><strong>Plain text example:</strong><br>Q: What is 2+2?<br>A) 3<br>B) 4 *<br>C) 5<br>D) 6</p>
                    <p><strong>LaTeX example:</strong><br>Q: Find the derivative of $f(x) = \sin(x)$ [MEDIUM]<br>A) $\cos(x)$<br>B) $-\cos(x)$ *<br>C) $\tan(x)$<br>D) $\sec(x)$</p>
                </div>
                <textarea id="quiz-import-text" placeholder="Paste your questions here..." style="width: 100%; height: 300px; padding: 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-color); color: var(--text-main); font-family: monospace; font-size: 0.9rem; resize: vertical;"></textarea>
                <p style="color: var(--text-muted); font-size: 0.85rem; margin-top: 1rem;">Format: Q: [question] | A) [option] | B) [option] * | ... Use LaTeX with $$ or $. Mark correct answer with * (e.g., B)*). Add [EASY], [MEDIUM], or [HARD] at the end of question line.</p>
                <div style="display: flex; gap: 1rem; margin-top: 2rem;">
                    <button id="quiz-import-save-btn" style="flex: 1; padding: 0.75rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; font-weight: 700; font-size: 1rem;">Create Quiz</button>
                    <button id="quiz-import-cancel-btn" style="flex: 1; padding: 0.75rem; background: #666; color: white; border: none; border-radius: var(--radius); cursor: pointer; font-weight: 700; font-size: 1rem;">Cancel</button>
                </div>
            </div>
        `;
        document.body.appendChild(quizImportModal);
    }
    
    // Show modal
    quizImportModal.style.display = 'flex';
    const textArea = document.getElementById('quiz-import-text');
    textArea.value = '';
    textArea.focus();
    
    // Parse and save handler
    document.getElementById('quiz-import-save-btn').onclick = () => {
        const rawText = textArea.value;
        if (!rawText.trim()) {
            showNotification('Please paste some questions', 'warning', 2000);
            return;
        }
        
        // Parse questions using same logic as bulk import
        const blocks = rawText.split(/Q:\s*/i).filter(b => b.trim().length > 0);
        let parsedQuestions = [];

        for (let block of blocks) {
            const lines = block.split('\n').map(l => l.trim()).filter(l => l.length > 0);
            if(lines.length < 4) continue;

            let questionLine = lines[0];
            let difficulty = 'MEDIUM';
            const difficultyMatch = questionLine.match(/\[([A-Z]+)\]\s*$/);
            if (difficultyMatch) {
                const tag = difficultyMatch[1].toUpperCase();
                if (['EASY', 'MEDIUM', 'HARD'].includes(tag)) {
                    difficulty = tag;
                    questionLine = questionLine.replace(/\s*\[[A-Z]+\]\s*$/, '');
                }
            }

            const question = questionLine;
            let options = [];
            let correctIdx = -1;

            for (let i = 1; i < lines.length; i++) {
                const line = lines[i];
                const match = line.match(/^([A-D])\)\s*(.+?)\s*(\*)?$/);
                if (match) {
                    const letter = match[1];
                    const optionText = match[2];
                    const isCorrect = match[3] === '*';
                    
                    options.push(optionText);
                    if (isCorrect) {
                        correctIdx = options.length - 1;
                    }
                }
            }

            if (options.length >= 2 && correctIdx >= 0) {
                parsedQuestions.push({
                    id: 'q_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                    question: question,
                    options: options,
                    correct: correctIdx,
                    difficulty: difficulty
                });
            }
        }

        if (parsedQuestions.length === 0) {
            showNotification('No valid questions found. Check format.', 'error', 2000);
            return;
        }

        // Save questions to lesson quiz
        lesson.quiz = parsedQuestions;
        
        // Save to Firebase if admin
        if (isAdmin && currentUser && db) {
            db.collection('examData').doc(currentUser.id).get().then(doc => {
                if (doc.exists) {
                    const adminData = doc.data();
                    if (adminData[subject] && adminData[subject].lessons) {
                        const lessonIdx = adminData[subject].lessons.findIndex(l => l.id === lesson.id);
                        if (lessonIdx !== -1) {
                            adminData[subject].lessons[lessonIdx].quiz = parsedQuestions;
                            db.collection('examData').doc(currentUser.id).update({
                                [`${subject}.lessons`]: adminData[subject].lessons
                            }).then(() => {
                                showNotification(`Quiz created with ${parsedQuestions.length} questions`, 'success', 2000);
                                quizImportModal.style.display = 'none';
                                renderAdminLessons(subject);
                            });
                        }
                    }
                }
            });
        }
    };
    
    // Cancel handler
    document.getElementById('quiz-import-cancel-btn').onclick = () => {
        quizImportModal.style.display = 'none';
    };
}

function takeQuizForLesson(lesson, subject) {
    console.log('📝 Taking lesson quiz:', lesson.title);
    
    if (!lesson.quiz || lesson.quiz.length === 0) {
        showNotification('This lesson has no quiz yet', 'info', 2000);
        return;
    }
    
    // Set up exam mode for lesson quiz
    currentLessonQuiz = {
        ...lesson,
        subject: subject || lesson.subject || activeSubject || null
    };
    examMode = 'lesson';
    
    // Set questions from lesson
    examQuestionsPool = [...lesson.quiz]; // Copy array to avoid mutations
    userAnswers = new Array(examQuestionsPool.length).fill(null);
    currentQuestionIndex = 0;
    
    // Navigate to Exam section
    const quizNav = document.querySelector('[data-target="quiz"]');
    if (quizNav) {
        quizNav.click();
    }
    
    // Hide start screen, show exam interface
    const startScreen = document.getElementById('quiz-start-screen');
    const examContainer = document.getElementById('quiz-container');
    if (startScreen) startScreen.classList.add('hidden');
    if (examContainer) examContainer.classList.remove('hidden');
    
    // Build navigator and start
    buildNavigator();
    loadQuestion(0);
    
    // Default 15 minutes for lesson quizzes
    examDuration = 15 * 60;
    startTimer();
}

function showLessonQuizModal(lesson, questions) {
    // Create quiz modal if doesn't exist
    let quizDisplayModal = document.getElementById('lesson-quiz-display-modal');
    if (!quizDisplayModal) {
        quizDisplayModal = document.createElement('div');
        quizDisplayModal.id = 'lesson-quiz-display-modal';
        quizDisplayModal.className = 'modal hidden';
        quizDisplayModal.style.cssText = `
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.5);
            z-index: 1000;
            align-items: center;
            justify-content: center;
            overflow-y: auto;
        `;
        document.body.appendChild(quizDisplayModal);
    }
    
    // Build quiz content
    let quizHTML = `
        <div style="background: var(--card-bg); border-radius: var(--radius-lg); padding: 2rem; max-width: 800px; border: 2px solid var(--border); margin: 2rem auto;">
            <h2 style="color: var(--text-main); margin-top: 0;">${lesson.title} - Quiz</h2>
            <p style="color: var(--text-muted); margin-bottom: 2rem;">${questions.length} question(s)</p>
            <div id="quiz-questions-container" style="display: flex; flex-direction: column; gap: 2rem;">
    `;
    
    // Add each question
    questions.forEach((q, idx) => {
        quizHTML += `
            <div style="padding: 1.5rem; background: var(--bg-color); border-radius: var(--radius); border: 1px solid var(--border);">
                <div style="font-weight: 700; color: var(--text-main); margin-bottom: 1rem;">Question ${idx + 1}: ${q.question}</div>
                <div style="display: flex; flex-direction: column; gap: 0.75rem;">
        `;
        
        q.options?.forEach((opt, optIdx) => {
            const isCorrect = optIdx === q.correct;
            quizHTML += `
                <label style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; color: var(--text-main);">
                    <input type="radio" name="q${idx}" value="${optIdx}" style="cursor: pointer;">
                    <span><strong>${String.fromCharCode(65 + optIdx)}</strong>) ${opt}</span>
                </label>
            `;
        });
        
        quizHTML += `
                </div>
            </div>
        `;
    });
    
    quizHTML += `
            </div>
            <div style="display: flex; gap: 1rem; margin-top: 2rem;">
                <button id="quiz-submit-btn" style="flex: 1; padding: 0.75rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; font-weight: 700;">Submit Quiz</button>
                <button id="quiz-close-btn" style="flex: 1; padding: 0.75rem; background: #666; color: white; border: none; border-radius: var(--radius); cursor: pointer; font-weight: 700;">Close</button>
            </div>
        </div>
    `;
    
    quizDisplayModal.innerHTML = quizHTML;
    quizDisplayModal.classList.remove('hidden');
    quizDisplayModal.style.display = 'flex';
    
    // Submit handler
    document.getElementById('quiz-submit-btn').onclick = () => {
        let correct = 0;
        let answered = 0;
        
        questions.forEach((q, idx) => {
            const selected = document.querySelector(`input[name="q${idx}"]:checked`);
            if (selected) {
                answered++;
                if (parseInt(selected.value) === q.correct) {
                    correct++;
                }
            }
        });
        
        const percentage = Math.round((correct / questions.length) * 100);
        showNotification(`Quiz Submitted!\n${correct}/${questions.length} correct (${percentage}%)`, 'success', 3000);
        quizDisplayModal.classList.add('hidden');
    };
    
    // Close handler
    document.getElementById('quiz-close-btn').onclick = () => {
        quizDisplayModal.classList.add('hidden');
    };
}

function viewAdminQuiz(lesson) {
    console.log('👁️ Viewing quiz for lesson:', lesson.title);
    
    if (!lesson.quiz || lesson.quiz.length === 0) {
        showNotification('This lesson has no quiz', 'warning', 2000);
        return;
    }
    
    const questions = lesson.quiz;
    
    // Create admin quiz view modal
    let adminQuizModal = document.getElementById('admin-quiz-view-modal');
    if (!adminQuizModal) {
        adminQuizModal = document.createElement('div');
        adminQuizModal.id = 'admin-quiz-view-modal';
        adminQuizModal.style.cssText = `
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.5);
            z-index: 1000;
            align-items: center;
            justify-content: center;
            overflow-y: auto;
        `;
        document.body.appendChild(adminQuizModal);
    }
    
    // Build quiz content with answer key
    let quizHTML = `
        <div style="background: var(--card-bg); border-radius: var(--radius-lg); padding: 2rem; max-width: 850px; border: 2px solid var(--border); margin: 2rem auto;">
            <h2 style="color: var(--text-main); margin-top: 0;">📋 Quiz Review: ${lesson.title}</h2>
            <p style="color: var(--text-muted); margin-bottom: 2rem;"><strong>Total Questions:</strong> ${questions.length}</p>
            <div id="admin-quiz-content" style="display: flex; flex-direction: column; gap: 2rem;">
    `;
    
    // Add each question with answer key
    questions.forEach((q, idx) => {
        const difficultyBadge = q.difficulty ? `<span style="background: ${getDifficultyColor(q.difficulty)}; padding: 0.3rem 0.8rem; border-radius: 0.5rem; font-size: 0.8rem; margin-left: 0.5rem; color: white;">${q.difficulty}</span>` : '';
        
        quizHTML += `
            <div style="padding: 1.5rem; background: var(--bg-color); border-radius: var(--radius); border: 2px solid var(--border);">
                <div style="font-weight: 700; color: var(--text-main); margin-bottom: 1rem; font-size: 1rem;">
                    Q${idx + 1}: <span class="admin-quiz-question">${q.question}</span> ${difficultyBadge}
                </div>
                <div style="display: flex; flex-direction: column; gap: 0.75rem;">
        `;
        
        q.options?.forEach((opt, optIdx) => {
            const isCorrect = optIdx === q.correct;
            const optionStyle = isCorrect 
                ? 'background: rgba(40, 167, 69, 0.15); border-left: 4px solid #28a745;' 
                : 'background: transparent; border-left: 4px solid transparent;';
            const correctMark = isCorrect ? ' ✓ <strong style="color: #28a745;">CORRECT</strong>' : '';
            
            quizHTML += `
                <div style="padding: 0.75rem; ${optionStyle}; color: var(--text-main); border-radius: 4px;">
                    <strong>${String.fromCharCode(65 + optIdx)})</strong> <span class="admin-quiz-option">${opt}</span>${correctMark}
                </div>
            `;
        });
        
        quizHTML += `
                </div>
            </div>
        `;
    });
    
    quizHTML += `
            </div>
            <div style="display: flex; gap: 1rem; margin-top: 2rem;">
                <button id="admin-quiz-close-btn" style="flex: 1; padding: 0.75rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; font-weight: 700;">Close</button>
            </div>
        </div>
    `;
    
    adminQuizModal.innerHTML = quizHTML;
    adminQuizModal.style.display = 'flex';
    
    // Render LaTeX in questions and options
    if (window.MathJax) {
        MathJax.typesetPromise().catch(err => console.log(err));
    }
    
    // Close handler
    document.getElementById('admin-quiz-close-btn').onclick = () => {
        adminQuizModal.style.display = 'none';
    };
}

function editAdminQuiz(lesson, subject) {
    console.log('✎ Editing quiz for lesson:', lesson.title);
    
    if (!lesson.quiz || lesson.quiz.length === 0) {
        showNotification('This lesson has no quiz to edit', 'warning', 2000);
        return;
    }
    
    // Convert existing quiz to text format
    let quizText = '';
    lesson.quiz.forEach(q => {
        quizText += `Q: ${q.question}`;
        if (q.difficulty) {
            quizText += ` [${q.difficulty}]`;
        }
        quizText += '\n';
        
        q.options?.forEach((opt, optIdx) => {
            const isCorrect = optIdx === q.correct ? ' *' : '';
            quizText += `${String.fromCharCode(65 + optIdx)}) ${opt}${isCorrect}\n`;
        });
        quizText += '\n';
    });
    
    // Create edit modal
    let editQuizModal = document.getElementById('edit-quiz-modal');
    if (!editQuizModal) {
        editQuizModal = document.createElement('div');
        editQuizModal.id = 'edit-quiz-modal';
        editQuizModal.style.cssText = `
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.5);
            z-index: 1000;
            align-items: center;
            justify-content: center;
            overflow-y: auto;
        `;
        document.body.appendChild(editQuizModal);
    }
    
    editQuizModal.innerHTML = `
        <div style="background: var(--card-bg); border-radius: var(--radius-lg); padding: 2rem; max-width: 900px; max-height: 90vh; overflow-y: auto; border: 2px solid var(--border);">
            <h2 style="color: var(--text-main); margin-top: 0;">Edit Quiz: ${lesson.title}</h2>
            <p style="color: var(--text-muted);">Edit existing questions or add new ones (supports LaTeX):</p>
            <div style="background: var(--bg-color); padding: 1.5rem; border-radius: var(--radius); margin-bottom: 1.5rem; border: 1px solid var(--border); font-size: 0.85rem; color: var(--text-muted);">
                <p><strong>Format examples:</strong><br>Q: What is 2+2?<br>A) 3<br>B) 4 *<br>C) 5<br>D) 6<br><br>Or with LaTeX: Q: Find $\int x \, dx$ [HARD]<br>A) $\frac{x^2}{2} + C$ *<br>B) $x^2 + C$</p>
            </div>
            <textarea id="edit-quiz-text" placeholder="Edit questions here..." style="width: 100%; height: 350px; padding: 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--bg-color); color: var(--text-main); font-family: monospace; font-size: 0.9rem; resize: vertical;"></textarea>
            <div style="display: flex; gap: 1rem; margin-top: 2rem;">
                <button id="edit-quiz-save-btn" style="flex: 1; padding: 0.75rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; font-weight: 700; font-size: 1rem;">Save Changes</button>
                <button id="edit-quiz-cancel-btn" style="flex: 1; padding: 0.75rem; background: #666; color: white; border: none; border-radius: var(--radius); cursor: pointer; font-weight: 700; font-size: 1rem;">Cancel</button>
            </div>
        </div>
    `;
    
    editQuizModal.style.display = 'flex';
    const editTextArea = document.getElementById('edit-quiz-text');
    editTextArea.value = quizText;
    editTextArea.focus();
    
    // Save handler
    document.getElementById('edit-quiz-save-btn').onclick = () => {
        const rawText = editTextArea.value;
        if (!rawText.trim()) {
            showNotification('Please paste some questions', 'warning', 2000);
            return;
        }
        
        // Parse questions using same logic as creation
        const blocks = rawText.split(/Q:\s*/i).filter(b => b.trim().length > 0);
        let parsedQuestions = [];

        for (let block of blocks) {
            const lines = block.split('\n').map(l => l.trim()).filter(l => l.length > 0);
            if(lines.length < 4) continue;

            let questionLine = lines[0];
            let difficulty = 'MEDIUM';
            const difficultyMatch = questionLine.match(/\[([A-Z]+)\]\s*$/);
            if (difficultyMatch) {
                const tag = difficultyMatch[1].toUpperCase();
                if (['EASY', 'MEDIUM', 'HARD'].includes(tag)) {
                    difficulty = tag;
                    questionLine = questionLine.replace(/\s*\[[A-Z]+\]\s*$/, '');
                }
            }

            const question = questionLine;
            let options = [];
            let correctIdx = -1;

            for (let i = 1; i < lines.length; i++) {
                const line = lines[i];
                const match = line.match(/^([A-D])\)\s*(.+?)\s*(\*)?$/);
                if (match) {
                    const letter = match[1];
                    const optionText = match[2];
                    const isCorrect = match[3] === '*';
                    
                    options.push(optionText);
                    if (isCorrect) {
                        correctIdx = options.length - 1;
                    }
                }
            }

            if (options.length >= 2 && correctIdx >= 0) {
                parsedQuestions.push({
                    id: 'q_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
                    question: question,
                    options: options,
                    correct: correctIdx,
                    difficulty: difficulty
                });
            }
        }

        if (parsedQuestions.length === 0) {
            showNotification('No valid questions found. Check format.', 'error', 2000);
            return;
        }

        // Save to Firebase
        lesson.quiz = parsedQuestions;
        
        if (isAdmin && currentUser && db) {
            db.collection('examData').doc(currentUser.id).get().then(doc => {
                if (doc.exists) {
                    const adminData = doc.data();
                    if (adminData[subject] && adminData[subject].lessons) {
                        const lessonIdx = adminData[subject].lessons.findIndex(l => l.id === lesson.id);
                        if (lessonIdx !== -1) {
                            adminData[subject].lessons[lessonIdx].quiz = parsedQuestions;
                            db.collection('examData').doc(currentUser.id).update({
                                [`${subject}.lessons`]: adminData[subject].lessons
                            }).then(() => {
                                showNotification(`Quiz updated with ${parsedQuestions.length} questions`, 'success', 2000);
                                editQuizModal.style.display = 'none';
                                renderAdminLessons(subject);
                            });
                        }
                    }
                }
            });
        }
    };
    
    // Cancel handler
    document.getElementById('edit-quiz-cancel-btn').onclick = () => {
        editQuizModal.style.display = 'none';
    };
}

function getDifficultyColor(difficulty) {
    switch(difficulty?.toUpperCase()) {
        case 'EASY': return '#28a745';
        case 'MEDIUM': return '#ffc107';
        case 'HARD': return '#dc3545';
        default: return '#6c757d';
    }
}

// ========== GOOGLE DRIVE INTEGRATION ==========

const GOOGLE_CLIENT_ID = '1072438390784-j35t2e3js48jelltfb6ai98u6067trl1.apps.googleusercontent.com';
let currentLessonForUpload = null;

function uploadPDF(lesson) {
    currentLessonForUpload = lesson;
    googleDriveFileIdInput.value = '';
    googleDriveModal.classList.remove('hidden');
    setTimeout(() => googleDriveFileIdInput.focus(), 100);
}

function viewPDF(lesson) {
    if (!lesson.pdfUrl) {
        showNotification('No PDF available for this lesson', 'error', 2000);
        return;
    }
    
    pdfViewerTitle.textContent = lesson.title;
    
    // Use Google Docs Viewer to embed Google Drive PDFs in iframe
    if (lesson.pdfUrl.includes('drive.google.com')) {
        const fileId = lesson.pdfId;
        const viewerUrl = `https://docs.google.com/viewer?url=https://drive.google.com/uc?id=${fileId}&export=pdf&embedded=true`;
        pdfViewerIframe.src = viewerUrl;
    } else {
        // Local data URL
        pdfViewerIframe.src = lesson.pdfUrl;
    }
    
    pdfViewerModal.classList.remove('hidden');
}

// Lesson button event listeners
if (createLessonBtn) {
    createLessonBtn.addEventListener('click', () => {
        lessonNameInput.value = '';
        lessonModal.classList.remove('hidden');
        setTimeout(() => lessonNameInput.focus(), 100);
    });
}

if (saveLessonBtn) {
    saveLessonBtn.addEventListener('click', () => {
        const name = lessonNameInput.value.trim();
        if (!name) {
            showNotification('Please enter a lesson name', 'warning', 2000);
            return;
        }
        
        if (editingLesson) {
            // Edit existing lesson
            if (editingLessonSubject && isAdmin) {
                // Admin editing admin lesson - save to Firebase
                db.collection('examData').doc(currentUser.id).get().then(doc => {
                    if (doc.exists) {
                        const data = doc.data();
                        if (data[editingLessonSubject] && data[editingLessonSubject].lessons) {
                            const lessonIdx = data[editingLessonSubject].lessons.findIndex(l => l.id === editingLesson.id);
                            if (lessonIdx > -1) {
                                data[editingLessonSubject].lessons[lessonIdx].title = name;
                                db.collection('examData').doc(currentUser.id).update({
                                    [`${editingLessonSubject}.lessons`]: data[editingLessonSubject].lessons
                                }).then(() => {
                                    showNotification(`Lesson renamed to "${name}"`, 'success', 2000);
                                    renderAdminLessons(editingLessonSubject);
                                    lessonModal.classList.add('hidden');
                                    editingLesson = null;
                                    editingLessonSubject = null;
                                });
                            }
                        }
                    }
                });
            } else {
                // User editing user lesson - save to localStorage
                editingLesson.title = name;
                saveDB();
                renderLessons(activeSubject);
                lessonModal.classList.add('hidden');
                editingLesson = null;
                showNotification(`Lesson renamed to "${name}"`, 'success', 2000);
            }
        } else {
            // Create new lesson
            if (isAdmin) {
                // Admin creating admin lesson - save to Firebase
                const newLesson = {
                    id: 'lesson_' + Date.now(),
                    title: name,
                    pdfUrl: null,
                    pdfName: null,
                    pdfId: null,
                    isAdmin: true,
                    isPublished: Boolean(false),
                    quiz: [],
                    createdAt: new Date().toISOString()
                };
                
                db.collection('examData').doc(currentUser.id).get().then(doc => {
                    let data = doc.exists ? doc.data() : {};
                    
                    // Initialize subject structure if it doesn't exist
                    if (!data[activeSubject]) {
                        data[activeSubject] = { courses: [], lessons: [] };
                    }
                    
                    // Initialize lessons array if it doesn't exist
                    if (!data[activeSubject].lessons) {
                        data[activeSubject].lessons = [];
                    }
                    
                    data[activeSubject].lessons.push(newLesson);
                    
                    db.collection('examData').doc(currentUser.id).set(data, { merge: true }).then(() => {
                        showNotification(`Lesson "${name}" created`, 'success', 2000);
                        renderAdminLessons(activeSubject);
                        lessonModal.classList.add('hidden');
                    }).catch(error => {
                        console.error('❌ Save error:', error);
                        showNotification('Failed to create lesson', 'error', 2000);
                    });
                }).catch(error => {
                    console.error('❌ Get error:', error);
                    showNotification('Failed to access database', 'error', 2000);
                });
            } else {
                // User creating user lesson - save to localStorage
                if (!eceDB[activeSubject].lessons) {
                    eceDB[activeSubject].lessons = [];
                }
                
                const newLesson = {
                    id: 'lesson_' + Date.now(),
                    title: name,
                    pdfUrl: null,
                    pdfName: null,
                    pdfId: null,
                    isAdmin: false,
                    createdAt: new Date().toISOString()
                };
                
                eceDB[activeSubject].lessons.push(newLesson);
                saveDB();
                renderLessons(activeSubject);
                lessonModal.classList.add('hidden');
                showNotification(`Lesson "${name}" created`, 'success', 2000);
            }
        }
    });
}

if (cancelLessonBtn) {
    cancelLessonBtn.addEventListener('click', () => {
        lessonModal.classList.add('hidden');
        editingLesson = null;
    });
}

// Allow Enter key to create lesson
if (lessonNameInput) {
    lessonNameInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            saveLessonBtn.click();
        }
    });
}

if (backToSubjectsLessonsBtn) {
    backToSubjectsLessonsBtn.addEventListener('click', () => {
        lessonsStudio.classList.add('hidden');
        subjectsLanding.classList.remove('hidden');
        activeSubject = null;
    });
}

// Admin Lessons Manager buttons
if (backToSubjectsAdminLessonsBtn) {
    backToSubjectsAdminLessonsBtn.addEventListener('click', () => {
        adminLessonsManager.classList.add('hidden');
        subjectsLanding.classList.remove('hidden');
        activeSubject = null;
    });
}

if (createAdminLessonBtn) {
    console.log('✅ Admin create lesson button found and listener attached');
    createAdminLessonBtn.addEventListener('click', () => {
        console.log('📝 Admin create lesson clicked');
        editingLesson = null;
        editingLessonSubject = null;
        lessonNameInput.value = '';
        lessonModal.classList.remove('hidden');
        setTimeout(() => lessonNameInput.focus(), 100);
    });
} else {
    console.error('❌ Admin create lesson button NOT found - element with id "create-admin-lesson-btn" not in DOM');
}

if (closePdfViewerBtn) {
    closePdfViewerBtn.addEventListener('click', () => {
        pdfViewerModal.classList.add('hidden');
        pdfViewerIframe.src = '';
    });
}

// Close PDF viewer when clicking outside
if (pdfViewerModal) {
    pdfViewerModal.addEventListener('click', (e) => {
        if (e.target === pdfViewerModal) {
            pdfViewerModal.classList.add('hidden');
            pdfViewerIframe.src = '';
        }
    });
}

// Google Drive Modal Listeners
if (googleDriveOkBtn) {
    googleDriveOkBtn.addEventListener('click', () => {
        let fileId = googleDriveFileIdInput.value.trim();
        
        if (!fileId) {
            showNotification('Please enter a file ID', 'warning', 2000);
            return;
        }
        
        // Extract file ID if user pasted the full URL
        if (fileId.includes('/file/d/')) {
            const match = fileId.match(/\/file\/d\/([a-zA-Z0-9-_]+)/);
            if (match) {
                fileId = match[1];
            }
        }
        
        if (currentLessonForUpload) {
            const pdfUrl = `https://drive.google.com/file/d/${fileId}/view`;
            
            // Check if it's an admin uploading to an admin lesson
            if (isAdmin && currentLessonSubject && currentLessonForUpload.isAdmin) {
                // Save to Firebase
                db.collection('examData').doc(currentUser.id).get().then(doc => {
                    if (doc.exists) {
                        const data = doc.data();
                        if (data[currentLessonSubject] && data[currentLessonSubject].lessons) {
                            const lessonIdx = data[currentLessonSubject].lessons.findIndex(l => l.id === currentLessonForUpload.id);
                            if (lessonIdx > -1) {
                                data[currentLessonSubject].lessons[lessonIdx].pdfUrl = pdfUrl;
                                data[currentLessonSubject].lessons[lessonIdx].pdfId = fileId;
                                data[currentLessonSubject].lessons[lessonIdx].pdfName = 'PDF from Google Drive';
                                
                                db.collection('examData').doc(currentUser.id).update({
                                    [`${currentLessonSubject}.lessons`]: data[currentLessonSubject].lessons
                                }).then(() => {
                                    showNotification('PDF linked successfully', 'success', 2000);
                                    renderAdminLessons(currentLessonSubject);
                                    googleDriveModal.classList.add('hidden');
                                    currentLessonForUpload = null;
                                    currentLessonSubject = null;
                                });
                            }
                        }
                    }
                });
            } else {
                // Save to localStorage for user lessons
                currentLessonForUpload.pdfUrl = pdfUrl;
                currentLessonForUpload.pdfId = fileId;
                currentLessonForUpload.pdfName = 'PDF from Google Drive';
                saveDB();
                renderLessons(activeSubject);
                googleDriveModal.classList.add('hidden');
                showNotification('PDF linked successfully', 'success', 2000);
                currentLessonForUpload = null;
                currentLessonSubject = null;
            }
        }
    });
}

if (googleDriveCancelBtn) {
    googleDriveCancelBtn.addEventListener('click', () => {
        googleDriveModal.classList.add('hidden');
        googleDriveFileIdInput.value = '';
        currentLessonForUpload = null;
    });
}

// Allow Enter key to submit Google Drive file ID
if (googleDriveFileIdInput) {
    googleDriveFileIdInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            googleDriveOkBtn.click();
        }
    });
}

// Close modal when clicking outside
if (googleDriveModal) {
    googleDriveModal.addEventListener('click', (e) => {
        if (e.target === googleDriveModal) {
            googleDriveModal.classList.add('hidden');
            googleDriveFileIdInput.value = '';
            currentLessonForUpload = null;
        }
    });
}

function renderQuestions(course) {
    document.getElementById('q-count').textContent = course.questions.length;
    questionsListContainer.innerHTML = '';
    const bulkActions = document.getElementById('bulk-actions');
    
    if(course.questions.length === 0) {
        bulkActions.classList.add('hidden');
        questionsListContainer.innerHTML = '<div class="text-muted" style="padding: 2rem; border: 1px dashed var(--border); border-radius: var(--radius); text-align: center;">No questions yet. Use Bulk Import to add some.</div>';
        return;
    }

    bulkActions.classList.remove('hidden');

    course.questions.forEach((q, idx) => {
        let optsHtml = '';
        q.options.forEach((opt, oIdx) => {
            const isCorrect = (oIdx === q.correct);
            optsHtml += `<div class="${isCorrect ? 'opt-correct' : ''}">
                ${isCorrect ? '✓ ' : '• '}${opt}
            </div>`;
        });

        const qEl = document.createElement('div');
        qEl.className = 'question-item';
        qEl.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
                <div class="q-meta" style="margin-bottom: 0;">
                    <input type="checkbox" class="q-select-checkbox" data-idx="${idx}" style="margin-right: 0.5rem; accent-color: var(--primary);"> 
                    Question ${idx + 1}
                </div>
                <button class="q-action-btn delete-single-btn" data-idx="${idx}" style="background: none; border: none; color: var(--error); cursor: pointer; font-size: 0.85rem; font-weight: 600;">Delete</button>
            </div>
            <div class="q-text">${q.question}</div>
            <div class="q-opts">${optsHtml}</div>
        `;
        questionsListContainer.appendChild(qEl);
    });
    
    // Trigger MathJax rendering for question bank
    if (window.MathJax) {
        MathJax.typesetPromise().catch(err => console.log(err));
    }
}

// Delegate single delete click
questionsListContainer.addEventListener('click', (e) => {
    if (e.target.classList.contains('delete-single-btn')) {
        const idx = parseInt(e.target.getAttribute('data-idx'));
        if(confirm("Are you sure you want to delete this question?")) {
            const course = eceDB[activeSubject].courses.find(c => c.id === activeCourseId);
            course.questions.splice(idx, 1);
            saveDB();
            renderQuestions(course);
            renderCourses(); // Updates counts on previous screen in background
        }
    }
});

// Select All Toggle
selectAllBtn.addEventListener('click', () => {
    const checkboxes = document.querySelectorAll('.q-select-checkbox');
    const allChecked = Array.from(checkboxes).every(cb => cb.checked);
    checkboxes.forEach(cb => cb.checked = !allChecked);
    selectAllBtn.textContent = allChecked ? "Select All" : "Deselect All";
});

// Delete Selected (Bulk)
deleteSelectedBtn.addEventListener('click', () => {
    const checkboxes = document.querySelectorAll('.q-select-checkbox');
    const checkedIndices = Array.from(checkboxes)
        .filter(cb => cb.checked)
        .map(cb => parseInt(cb.getAttribute('data-idx')))
        .sort((a,b) => b - a); // Sort descending so removing doesn't shift remaining indices down

    if (checkedIndices.length === 0) {
        alert("Please select at least one question to delete.");
        return;
    }

    if(confirm(`Are you sure you want to delete ${checkedIndices.length} selected question(s)?`)) {
        const course = eceDB[activeSubject].courses.find(c => c.id === activeCourseId);
        checkedIndices.forEach(idx => {
            course.questions.splice(idx, 1);
        });
        saveDB();
        renderQuestions(course);
        renderCourses(); // Update counts
        selectAllBtn.textContent = "Select All";
    }
});

// Editor Tabs
tabQuestions.addEventListener('click', switchToQuestionsTab);
tabBulkImport.addEventListener('click', switchToBulkImportTab);

function switchToQuestionsTab() {
    tabQuestions.classList.replace('btn-secondary', 'btn-primary');
    tabBulkImport.classList.replace('btn-primary', 'btn-secondary');
    questionsView.classList.remove('hidden');
    bulkImportView.classList.add('hidden');
    
    // Re-render in case we just imported
    const course = eceDB[activeSubject].courses.find(c => c.id === activeCourseId);
    renderQuestions(course);
}

function switchToBulkImportTab() {
    tabBulkImport.classList.replace('btn-secondary', 'btn-primary');
    tabQuestions.classList.replace('btn-primary', 'btn-secondary');
    bulkImportView.classList.remove('hidden');
    questionsView.classList.add('hidden');
    bulkImportText.value = '';
    importStatus.textContent = '';
}

// Bulk Importer Logic
processImportBtn.addEventListener('click', () => {
    const rawText = bulkImportText.value;
    if (!rawText.trim()) return;

    // Split by "Q:" ignoring case, ensuring we don't grab empty arrays
    const blocks = rawText.split(/Q:\s*/i).filter(b => b.trim().length > 0);
    let parsedQuestions = [];

    for (let block of blocks) {
        const lines = block.split('\n').map(l => l.trim()).filter(l => l.length > 0);
        if(lines.length < 4) continue; // Need at least Q, A, B, C/D with one marked with asterisk

        let questionLine = lines[0];
        
        // Extract difficulty tag [EASY], [MEDIUM], [HARD]
        let difficulty = 'MEDIUM'; // Default
        const difficultyMatch = questionLine.match(/\[([A-Z]+)\]\s*$/);
        if (difficultyMatch) {
            const tag = difficultyMatch[1].toUpperCase();
            if (['EASY', 'MEDIUM', 'HARD'].includes(tag)) {
                difficulty = tag;
                // Remove the difficulty tag from question text
                questionLine = questionLine.replace(/\s*\[[A-Z]+\]\s*$/, '');
            }
        }

        const question = questionLine;
        let options = [];
        let correctIdx = -1;

        for (let i = 1; i < lines.length; i++) {
            const line = lines[i];
            // Match patterns like "A) text" or "A) text *" or "A) text*"
            const match = line.match(/^([A-D])\)\s*(.+?)\s*(\*)?$/);
            if (match) {
                const letter = match[1];
                const optionText = match[2];
                const isCorrect = match[3] === '*';
                
                options.push(optionText);
                
                if (isCorrect) {
                    correctIdx = letter.charCodeAt(0) - 65; // A=0, B=1, C=2, D=3
                }
            }
        }

        // Validation - Must have 4 options and a correct answer marked
        if (options.length === 4 && correctIdx >= 0) {
            parsedQuestions.push({
                id: "q_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9),
                question,
                options,
                correct: correctIdx,
                subject: activeSubject,
                difficulty: difficulty
            });
        }
    }

    if (parsedQuestions.length > 0) {
        const course = eceDB[activeSubject].courses.find(c => c.id === activeCourseId);
        course.questions = [...course.questions, ...parsedQuestions];
        saveDB();
        
        importStatus.textContent = `✓ Successfully imported ${parsedQuestions.length} questions!`;
        importStatus.style.color = "var(--success)";
        setTimeout(switchToQuestionsTab, 1500);
    } else {
        importStatus.textContent = "✗ Parsing failed. Check formatting.";
        importStatus.style.color = "var(--error)";
    }
    
    // Trigger MathJax rerender
    if (window.MathJax) {
        MathJax.typesetPromise().catch(err => console.log(err));
    }
});

async function saveDB() {
    // Save to local storage for guests and logged-in users (localStorage serves as cache)
    const key = getUserDataKey();
    console.log(`💾 Saving exam data to localStorage`, {
        key: key,
        currentUser: currentUser?.id || 'GUEST',
        subjectCount: Object.keys(eceDB).length,
        totalCourses: Object.values(eceDB).reduce((sum, s) => sum + (s.courses?.length || 0), 0),
        totalQuestions: Object.values(eceDB).reduce((sum, s) => sum + (s.courses?.reduce((cs, c) => cs + (c.questions?.length || 0), 0) || 0), 0)
    });
    
    try {
        await saveExamData(eceDB);
        return Promise.resolve();
    } catch (error) {
        console.error('Error in saveDB:', error);
        throw error;
    }
}

// --- Professional Mock Exam Logic integration with Local CMS ---
let examQuestionsPool = [];
let userAnswers = [];
let currentQuestionIndex = 0;
let timerInterval;
let examDuration = 5 * 60; // Default: 5 mins simulation (will be customizable)
let examMode = 'practice'; // 'practice' or 'mockboard'

// Mock Board sectioned exam variables
let currentSection = 0; // 0=Math, 1=Electronics, 2=GEAS, 3=EST
let currentSubject = ''; // Current subject in mock board exam
const subjects = ['Mathematics', 'Electronics', 'GEAS', 'EST'];
let sectionQuestionsPool = {}; // { subject: [questions] }
let sectionAnswers = {}; // { subject: [answers] }
let currentSectionIndex = 0; // Index within current section

const practiceQuizCard = document.getElementById('practice-quiz-card');
const mockBoardCard = document.getElementById('mock-board-card');
const startScreen = document.getElementById('quiz-start-screen');
const examContainer = document.getElementById('quiz-container');
const courseSelectionModal = document.getElementById('course-selection-modal');
const courseSelectionList = document.getElementById('course-selection-list');
const selectionEmpty = document.getElementById('selection-empty');
const cancelSelectionBtn = document.getElementById('cancel-selection-btn');
const confirmSelectionBtn = document.getElementById('confirm-selection-btn');
const backSelectionBtn = document.getElementById('back-selection-btn');
const selectionModalTitle = document.getElementById('selection-modal-title');
const selectionModalSubtitle = document.getElementById('selection-modal-subtitle');

let selectedCourseDataForExam = null;
let selectedSubjectForExam = null;
let selectionStep = 'subject';

const prevBtn = document.getElementById('prev-btn');
const nextBtn = document.getElementById('next-btn');
const submitBtn = document.getElementById('submit-exam-btn');

const optionsContainer = document.getElementById('options-container');
const questionText = document.getElementById('question-text');
const counterText = document.getElementById('question-counter');
const subjectBadge = document.getElementById('subject-badge');
const timerText = document.getElementById('timer');
const navGrid = document.getElementById('question-nav');
const examMain = document.querySelector('.exam-main');


practiceQuizCard.addEventListener('click', () => {
    examMode = 'practice';
    showSubjectSelection();
});

mockBoardCard.addEventListener('click', () => {
    examMode = 'mockboard';
    showMockBoardSettings();
});

cancelSelectionBtn.addEventListener('click', hideCourseSelection);
backSelectionBtn.addEventListener('click', goBackToSubjects);
confirmSelectionBtn.addEventListener('click', confirmCourseSelection);
prevBtn.addEventListener('click', navigatePrev);
nextBtn.addEventListener('click', navigateNext);
submitBtn.addEventListener('click', finalizeExam);

// Mock Board Event Listeners
const mockBoardSettingsModal = document.getElementById('mock-board-settings-modal');
const cancelMockboardBtn = document.getElementById('cancel-mockboard-btn');
const confirmMockboardBtn = document.getElementById('confirm-mockboard-btn');

cancelMockboardBtn.addEventListener('click', () => {
    mockBoardSettingsModal.classList.add('hidden');
    startScreen.classList.remove('hidden'); // Show the two cards again
});

confirmMockboardBtn.addEventListener('click', confirmMockBoardSetup);

// Time Customization Event Listeners
const timeCustomizationModal = document.getElementById('time-customization-modal');
const practiceTimeInputs = document.getElementById('practice-time-inputs');
const mockboardTimeInputs = document.getElementById('mockboard-time-inputs');
const examHoursInput = document.getElementById('exam-hours');
const examMinutesInput = document.getElementById('exam-minutes');
const timeDisplay = document.getElementById('time-display');
const mathTimeInput = document.getElementById('math-time');
const electronicsTimeInput = document.getElementById('electronics-time');
const geasTimeInput = document.getElementById('geas-time');
const estTimeInput = document.getElementById('est-time');
const mockboardTimeDisplay = document.getElementById('mockboard-time-display');
const timeModalSubtitle = document.getElementById('time-modal-subtitle');
const cancelTimeBtn = document.getElementById('cancel-time-btn');
const confirmTimeBtn = document.getElementById('confirm-time-btn');

let timeModalMode = 'practice'; // 'practice' or 'mockboard'
let subjectTimes = {}; // { "Mathematics": minutes, ... }

examHoursInput.addEventListener('change', updateTimeDisplay);
examMinutesInput.addEventListener('change', updateTimeDisplay);
mathTimeInput.addEventListener('change', updateMockboardTimeDisplay);
electronicsTimeInput.addEventListener('change', updateMockboardTimeDisplay);
geasTimeInput.addEventListener('change', updateMockboardTimeDisplay);
estTimeInput.addEventListener('change', updateMockboardTimeDisplay);

cancelTimeBtn.addEventListener('click', () => {
    timeCustomizationModal.classList.add('hidden');
    // Return based on mode
    if (timeModalMode === 'practice') {
        courseSelectionModal.classList.remove('hidden');
    } else {
        mockBoardSettingsModal.classList.remove('hidden');
    }
});

confirmTimeBtn.addEventListener('click', () => {
    if (timeModalMode === 'practice') {
        const hours = parseInt(examHoursInput.value) || 0;
        const minutes = parseInt(examMinutesInput.value) || 0;
        examDuration = (hours * 60 + minutes) * 60; // Convert to seconds
        
        if (examDuration === 0) {
            alert('Please set a duration greater than 0.');
            return;
        }
        
        timeCustomizationModal.classList.add('hidden');
        initializeExam();
    } else {
        // Mock Board - save per-subject times
        subjectTimes = {
            'Mathematics': parseInt(mathTimeInput.value) || 60,
            'Electronics': parseInt(electronicsTimeInput.value) || 60,
            'GEAS': parseInt(geasTimeInput.value) || 60,
            'EST': parseInt(estTimeInput.value) || 60
        };
        
        const allTimesValid = Object.values(subjectTimes).every(t => t > 0);
        if (!allTimesValid) {
            alert('All subject times must be greater than 0.');
            return;
        }
        
        timeCustomizationModal.classList.add('hidden');
        initializeMockBoard();
    }
});

function updateTimeDisplay() {
    const hours = parseInt(examHoursInput.value) || 0;
    const minutes = parseInt(examMinutesInput.value) || 0;
    const h = hours.toString().padStart(2, '0');
    const m = minutes.toString().padStart(2, '0');
    timeDisplay.textContent = `${h}:${m}:00`;
}

function updateMockboardTimeDisplay() {
    const totalMinutes = (parseInt(mathTimeInput.value) || 60) + 
                        (parseInt(electronicsTimeInput.value) || 60) + 
                        (parseInt(geasTimeInput.value) || 60) + 
                        (parseInt(estTimeInput.value) || 60);
    mockboardTimeDisplay.textContent = `${totalMinutes} minutes`;
}

function showSubjectSelection() {
    selectionStep = 'subject';
    selectedSubjectForExam = null;
    selectedCourseDataForExam = null;
    
    selectionModalTitle.textContent = 'Select a Subject';
    selectionModalSubtitle.textContent = 'Choose a subject module to take the exam from:';
    courseSelectionList.innerHTML = '';
    backSelectionBtn.classList.add('hidden');
    confirmSelectionBtn.classList.add('hidden');
    
    // Check if there are any courses in the database
    let hasCourses = false;
    Object.entries(eceDB).forEach(([moduleName, moduleObj]) => {
        if (moduleObj.courses.length > 0) hasCourses = true;
    });
    
    if (!hasCourses) {
        selectionEmpty.classList.remove('hidden');
        courseSelectionModal.classList.remove('hidden');
        return;
    }
    
    selectionEmpty.classList.add('hidden');
    
    // Display all subjects with their course counts
    Object.entries(eceDB).forEach(([moduleName, moduleObj]) => {
        const courseCount = moduleObj.courses.length;
        const totalQuestions = moduleObj.courses.reduce((sum, course) => sum + course.questions.length, 0);
        
        if (courseCount > 0) {
            const item = document.createElement('div');
            item.className = 'course-selection-item';
            item.innerHTML = `
                <div class="course-name">${moduleName}</div>
                <div class="course-info">${courseCount} Course${courseCount !== 1 ? 's' : ''} • ${totalQuestions} Questions</div>
            `;
            item.addEventListener('click', () => {
                showCourseSelectionForSubject(moduleName);
            });
            courseSelectionList.appendChild(item);
        }
    });
    
    courseSelectionModal.classList.remove('hidden');
}

function showCourseSelectionForSubject(subject) {
    selectionStep = 'course';
    selectedSubjectForExam = subject;
    selectedCourseDataForExam = null;
    
    selectionModalTitle.textContent = `Select a Course - ${subject}`;
    selectionModalSubtitle.textContent = `Choose a course from ${subject} to take the exam:`;
    courseSelectionList.innerHTML = '';
    backSelectionBtn.classList.remove('hidden');
    confirmSelectionBtn.classList.add('hidden');
    
    const courses = eceDB[subject].courses;
    
    if (courses.length === 0) {
        selectionEmpty.classList.remove('hidden');
        return;
    }
    
    selectionEmpty.classList.add('hidden');
    confirmSelectionBtn.classList.remove('hidden');
    
    courses.forEach((course) => {
        const item = document.createElement('div');
        item.className = 'course-selection-item';
        item.innerHTML = `
            <div class="course-name">${course.title}</div>
            <div class="course-info">${course.questions.length} Questions</div>
        `;
        item.addEventListener('click', () => {
            // Deselect all items
            document.querySelectorAll('.course-selection-item').forEach(el => el.classList.remove('selected'));
            // Select this item
            item.classList.add('selected');
            // Set the selected course
            selectedCourseDataForExam = { ...course, moduleName: subject };
        });
        courseSelectionList.appendChild(item);
    });
}

function goBackToSubjects() {
    showSubjectSelection();
}

function hideCourseSelection() {
    courseSelectionModal.classList.add('hidden');
    startScreen.classList.remove('hidden');
    selectedCourseDataForExam = null;
    selectedSubjectForExam = null;
    selectionStep = 'subject';
}

function confirmCourseSelection() {
    if (!selectedCourseDataForExam) {
        alert('Please select a course before proceeding.');
        return;
    }
    
    if (selectedCourseDataForExam.questions.length === 0) {
        alert('This course has no questions. Please add questions before taking the exam.');
        return;
    }
    
    courseSelectionModal.classList.add('hidden');
    // Show time customization modal
    timeModalMode = 'practice';
    timeModalSubtitle.textContent = 'Customize the time limit for your exam. Default is 5 minutes.';
    practiceTimeInputs.classList.remove('hidden');
    mockboardTimeInputs.classList.add('hidden');
    examHoursInput.value = '0';
    examMinutesInput.value = '5';
    updateTimeDisplay();
    timeCustomizationModal.classList.remove('hidden');
}

function shuffleArray(array) {
    let curId = array.length, rndId;
    while (0 !== curId) {
        rndId = Math.floor(Math.random() * curId);
        curId -= 1;
        [array[curId], array[rndId]] = [array[rndId], array[curId]];
    }
    return array;
}

function triggerFade() {
    examMain.classList.remove('fade-in-quick');
    void examMain.offsetWidth; // Reflow to trigger restart
    examMain.classList.add('fade-in-quick');
}

// Mock Board Configuration Storage
let mockBoardConfig = {}; // { "Mathematics": { "CourseID": quantity }, ... }

function showMockBoardSettings() {
    startScreen.classList.add('hidden');
    mockBoardSettingsModal.classList.remove('hidden');
    
    const subjectsContainer = document.getElementById('mock-board-subjects-container');
    subjectsContainer.innerHTML = '';
    mockBoardConfig = {};
    
    const subjects = ['Mathematics', 'Electronics', 'GEAS', 'EST'];
    const subjectWeights = {
        'Mathematics': '20%',
        'Electronics': '30%',
        'GEAS': '20%',
        'EST': '30%'
    };
    
    // Load accessible questions (user's own + admin's public)
    Promise.resolve(getAccessibleQuestions()).then(questionsDB => {
        subjects.forEach(subject => {
            const subjectEl = document.createElement('div');
            subjectEl.style.cssText = 'border: 2px solid var(--border); border-radius: var(--radius); overflow: hidden; background: var(--card-bg); transition: all 0.2s;';
            
            const headerEl = document.createElement('div');
            headerEl.style.cssText = 'padding: 1.25rem 1.5rem; background: var(--bg-color); cursor: pointer; display: flex; justify-content: space-between; align-items: center; font-weight: 700; font-size: 1.05rem; border-bottom: 2px solid var(--border);';
            headerEl.innerHTML = `
                <span style="color: var(--text-main);">${subject} <span class="text-muted" style="font-size: 0.85rem; font-weight: 500; margin-left: 0.5rem;">(Weight: ${subjectWeights[subject]})</span></span>
                <span id="arrow-${subject}" style="font-size: 1.2rem; transition: transform 0.3s;">▼</span>
            `;
            
            const coursesContainerEl = document.createElement('div');
            coursesContainerEl.id = `courses-${subject}`;
            coursesContainerEl.className = 'mockboard-courses-scroll';
            coursesContainerEl.style.cssText = 'padding: 1.5rem; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 1.25rem; max-height: clamp(180px, 42vh, 360px); overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; scrollbar-gutter: stable;';
            
            const courses = questionsDB[subject]?.courses || [];
            
            if (courses.length === 0) {
                coursesContainerEl.innerHTML = '<p class="text-muted" style="font-size: 0.9rem;">No courses available</p>';
            } else {
                mockBoardConfig[subject] = {};
                courses.forEach(course => {
                    const courseEl = document.createElement('div');
                    courseEl.style.cssText = 'display: flex; justify-content: space-between; align-items: center; padding: 1.25rem; background: var(--bg-alt); border-radius: 8px; border: 1px solid var(--border); transition: all 0.2s;';
                    const adminBadge = course.isAdmin ? ' <span style="font-size:0.8rem; color:var(--accent); background: rgba(255,165,0,0.15); padding: 0.35rem 0.7rem; border-radius: 4px; font-weight: 600;">[Admin]</span>' : '';
                    courseEl.innerHTML = `
                        <div style="flex: 1; margin-right: 1rem;">
                            <div style="font-weight: 600; font-size: 1rem; color: var(--text-main); margin-bottom: 0.5rem;">${course.title}${adminBadge}</div>
                            <div class="text-muted" style="font-size: 0.9rem;">${course.questions.length} question${course.questions.length !== 1 ? 's' : ''} available</div>
                        </div>
                        <input type="number" min="0" max="${course.questions.length}" value="0" data-subject="${subject}" data-course-id="${course.id}" class="mock-board-quantity-input" style="width: 80px; padding: 0.75rem; border: 2px solid var(--border); border-radius: 6px; background: var(--bg-color); color: var(--text-main); font-size: 1rem; text-align: center; font-weight: 600;">
                    `;
                    courseEl.onmouseenter = () => {
                        courseEl.style.borderColor = 'var(--primary)';
                        courseEl.style.backgroundColor = 'var(--card-bg)';
                    };
                    courseEl.onmouseleave = () => {
                        courseEl.style.borderColor = 'var(--border)';
                        courseEl.style.backgroundColor = 'var(--bg-alt)';
                    };
                    coursesContainerEl.appendChild(courseEl);
                });
            }
            
            let isExpanded = true;
            headerEl.addEventListener('click', () => {
                isExpanded = !isExpanded;
                coursesContainerEl.style.display = isExpanded ? 'flex' : 'none';
                document.getElementById(`arrow-${subject}`).style.transform = isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)';
            });
            
            subjectEl.appendChild(headerEl);
            subjectEl.appendChild(coursesContainerEl);
            subjectsContainer.appendChild(subjectEl);
        });
        
        // Add event listeners to quantity inputs (after DOM is created)
        document.querySelectorAll('.mock-board-quantity-input').forEach(input => {
            input.addEventListener('change', updateMockBoardTotal);
        });
        
        updateMockBoardTotal();
    });
}

function updateMockBoardTotal() {
    let total = 0;
    document.querySelectorAll('.mock-board-quantity-input').forEach(input => {
        const subject = input.getAttribute('data-subject');
        const courseId = input.getAttribute('data-course-id');
        const quantity = parseInt(input.value) || 0;
        
        if (!mockBoardConfig[subject]) mockBoardConfig[subject] = {};
        mockBoardConfig[subject][courseId] = quantity;
        
        total += quantity;
    });
    
    document.getElementById('mock-board-total-count').textContent = total;
}

// Get accessible questions: user's own + admin's public questions + admin's assigned private questions
async function getAccessibleQuestions() {
    // Start with user's own questions
    const allQuestions = JSON.parse(JSON.stringify(eceDB)); // Deep copy
    
    // If logged in, also fetch admin's public AND assigned questions from Firebase
    if (currentUser && db) {
        try {
            const adminsSnapshot = await db.collection('users').where('isAdmin', '==', true).get();
            
            for (const adminDoc of adminsSnapshot.docs) {
                const adminId = adminDoc.id;
                const adminExamDataSnap = await db.collection('examData').doc(adminId).get();
                
                if (adminExamDataSnap.exists) {
                    const adminData = adminExamDataSnap.data();
                    const currentUserEmail = (currentUser.email || '').toLowerCase();
                    
                    // Merge admin's public AND assigned private courses/questions into user's eceDB
                    for (const subject in adminData) {
                        if (!allQuestions[subject]) {
                            allQuestions[subject] = { courses: [] };
                        }
                        
                        for (const adminCourse of adminData[subject].courses || []) {
                            // Filter for questions that are:
                            // 1. Public (everyone sees them)
                            // 2. Private but assigned to this user (only assigned users see them)
                            const accessibleQuestions = (adminCourse.questions || []).filter(q => {
                                const isPublic = q.visibility === 'public' || !q.visibility;
                                const isAssignedToUser = q.assignedTo && Array.isArray(q.assignedTo) && 
                                                       q.assignedTo.some(email => email.toLowerCase() === currentUserEmail);
                                return isPublic || isAssignedToUser;
                            });
                            
                            if (accessibleQuestions.length > 0) {
                                // Check if course already exists in user's data
                                const existingCourse = allQuestions[subject].courses.find(c => c.id === adminCourse.id);
                                if (!existingCourse) {
                                    // Add admin's course with accessible questions
                                    allQuestions[subject].courses.push({
                                        ...adminCourse,
                                        questions: accessibleQuestions,
                                        isAdmin: true
                                    });
                                }
                            }
                        }
                    }
                }
            }
        } catch (error) {
            console.warn('Could not load admin public questions:', error);
            // Continue with just user's own questions
        }
    }
    
    return allQuestions;
}

function confirmMockBoardSetup() {
    const total = parseInt(document.getElementById('mock-board-total-count').textContent) || 0;
    
    if (total === 0) {
        alert('Please select at least one question from any course.');
        return;
    }
    
    mockBoardSettingsModal.classList.add('hidden');
    // Show time customization modal
    timeModalMode = 'mockboard';
    timeModalSubtitle.textContent = 'Set a time limit for each subject. You can take breaks between sections.';
    practiceTimeInputs.classList.add('hidden');
    mockboardTimeInputs.classList.remove('hidden');
    updateMockboardTimeDisplay();
    timeCustomizationModal.classList.remove('hidden');
}

function initializeMockBoard() {
    startScreen.classList.add('hidden');
    examContainer.classList.remove('hidden');
    
    // Hide dock and show quit button
    enterExamMode();
    
    // Collect questions organized by subject
    sectionQuestionsPool = {};
    sectionAnswers = {};
    
    // Use accessible questions (user's own + admin's public)
    const questionsDB = getAccessibleQuestions();
    
    Promise.resolve(questionsDB).then(questionsDB => {
        subjects.forEach(subject => {
            sectionQuestionsPool[subject] = [];
            const subjectCourses = mockBoardConfig[subject] || {};
            
            const subjectObj = questionsDB[subject];
            if (subjectObj && subjectObj.courses) {
                subjectObj.courses.forEach(course => {
                    const quantity = subjectCourses[course.id] || 0;
                    if (quantity > 0) {
                        // Add up to 'quantity' questions from this course
                        const selectedQuestions = course.questions.slice(0, quantity);
                        sectionQuestionsPool[subject].push(...selectedQuestions);
                    }
                });
            }
            
            // Shuffle questions within each subject
            sectionQuestionsPool[subject] = shuffleArray([...sectionQuestionsPool[subject]]);
            sectionAnswers[subject] = new Array(sectionQuestionsPool[subject].length).fill(null);
        });
        
        // Find first non-empty subject
        currentSection = 0;
        while (currentSection < subjects.length && sectionQuestionsPool[subjects[currentSection]].length === 0) {
            currentSection++;
        }
        
        if (currentSection >= subjects.length) {
            alert('No questions selected for any subject.');
            return;
        }
        
        // Load first section
        loadNextSection();
    });
}

function loadNextSection() {
    if (currentSection >= subjects.length) {
        // All sections complete - show results
        timeCustomizationModal.classList.add('hidden');
        finalizeMockBoard();
        return;
    }
    
    // Skip empty sections
    while (currentSection < subjects.length && sectionQuestionsPool[subjects[currentSection]].length === 0) {
        currentSection++;
    }
    
    if (currentSection >= subjects.length) {
        finalizeMockBoard();
        return;
    }
    
    // Ensure exam mode is active for next section
    enterExamMode();
    
    // Set up current section
    currentSubject = subjects[currentSection];
    examQuestionsPool = sectionQuestionsPool[currentSubject];
    userAnswers = sectionAnswers[currentSubject];
    currentQuestionIndex = 0;
    
    // Update header to show section
    subjectBadge.textContent = `${currentSubject} Section (${currentSection + 1} of 4)`;
    
    buildNavigator();
    loadQuestion();
    
    examDuration = (subjectTimes[currentSubject] || 60) * 60; // Convert to seconds
    startTimer();
}

function finalizeMockBoard() {
    clearInterval(timerInterval);
    
    // Exit exam mode
    exitExamMode();
    
    // Calculate scores per subject with weighted results
    const scores = {};
    const weights = {
        'Mathematics': 0.20,
        'Electronics': 0.30,
        'GEAS': 0.20,
        'EST': 0.30
    };
    
    let weightedTotal = 0;
    
    subjects.forEach(subject => {
        const answers = sectionAnswers[subject];
        const questions = sectionQuestionsPool[subject];
        let correct = 0;
        
        answers.forEach((answer, idx) => {
            if (answer === questions[idx].correct) {
                correct++;
            }
        });
        
        const score = questions.length > 0 ? (correct / questions.length) * 100 : 0;
        scores[subject] = { correct, total: questions.length, percentage: score };
        weightedTotal += score * weights[subject];
    });
    
    // Store mock board results in exam history
    const mockBoardResult = {
        mode: 'mockboard',
        type: 'Mock Board Exam',
        score: weightedTotal,
        subjectScores: scores,
        weightedScore: weightedTotal,
        sectionAnswers: sectionAnswers,
        sectionQuestions: sectionQuestionsPool
    };
    
    recordExamResult(mockBoardResult);
    
    // Display results
    displayMockBoardResults(scores, weightedTotal);
    
    // Trigger MathJax rendering for mock board results
    if (window.MathJax) {
        MathJax.typesetPromise().catch(err => console.log(err));
    }
}

function initializeExam() {
    startScreen.classList.add('hidden');
    examContainer.classList.remove('hidden');
    
    // Hide dock and show quit button
    enterExamMode();

    // Use the selected course or fallback to all questions
    let questionsToUse = selectedCourseDataForExam.questions;

    if (questionsToUse.length === 0) {
        alert("This course has no questions! Go back and add some via Bulk Import.");
        startScreen.classList.remove('hidden');
        examContainer.classList.add('hidden');
        return;
    }

    // Default simulation takes up to 10 questions from the selected course
    let limit = questionsToUse.length < 10 ? questionsToUse.length : 10;
    examQuestionsPool = shuffleArray([...questionsToUse]).slice(0, limit);
    userAnswers = new Array(examQuestionsPool.length).fill(null);
    currentQuestionIndex = 0;

    buildNavigator();
    loadQuestion(0);
    startTimer();
}

function buildNavigator() {
    navGrid.innerHTML = '';
    examQuestionsPool.forEach((_, index) => {
        const btn = document.createElement('button');
        btn.classList.add('nav-btn');
        btn.textContent = index + 1;
        btn.onclick = () => {
            if(currentQuestionIndex !== index) loadQuestion(index);
        };
        navGrid.appendChild(btn);
    });
}

function syncNavigator() {
    const navBtns = navGrid.children;
    for (let i = 0; i < navBtns.length; i++) {
        if (i === currentQuestionIndex) {
            navBtns[i].classList.add('active');
        } else {
            navBtns[i].classList.remove('active');
        }
        
        if (userAnswers[i] !== null) {
            navBtns[i].classList.add('answered');
        } else {
            navBtns[i].classList.remove('answered');
        }
    }
}

function loadQuestion(index) {
    triggerFade();
    currentQuestionIndex = index;
    const q = examQuestionsPool[currentQuestionIndex];
    
    // Support LaTeX in questions
    if (q.question && (q.question.includes('$') || q.question.includes('<'))) {
        questionText.innerHTML = q.question;
    } else {
        questionText.textContent = q.question;
    }
    
    counterText.textContent = `Question ${currentQuestionIndex + 1} of ${examQuestionsPool.length}`;
    
    // Display subject/section and difficulty
    let badgeText = q.subject || "General";
    if (examMode === 'mockboard') {
        badgeText = `${currentSubject} Section (${currentSection + 1} of 4)`;
    } else if (examMode === 'lesson' && currentLessonQuiz) {
        badgeText = `${currentLessonQuiz.title} (Lesson Quiz)`;
    }
    const difficulty = q.difficulty || 'MEDIUM';
    const difficultyColor = difficulty === 'EASY' ? '#4ade80' : difficulty === 'MEDIUM' ? '#facc15' : '#ef4444';
    subjectBadge.innerHTML = `${badgeText} <span style="margin-left: 1rem; padding: 0.25rem 0.75rem; border-radius: 4px; background: ${difficultyColor}20; color: ${difficultyColor}; font-weight: 600; font-size: 0.8rem;">${difficulty}</span>`;
    
    optionsContainer.innerHTML = '';
    q.options.forEach((opt, idx) => {
        const label = document.createElement('label');
        label.classList.add('exam-option-label');
        
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.name = 'exam-option';
        radio.value = idx;
        
        if (userAnswers[currentQuestionIndex] === idx) {
            radio.checked = true;
            label.classList.add('selected');
        }

        radio.onchange = () => {
            userAnswers[currentQuestionIndex] = idx;
            Array.from(optionsContainer.children).forEach(l => l.classList.remove('selected'));
            if(radio.checked) label.classList.add('selected');
            syncNavigator();
        };
        
        label.appendChild(radio);
        const textSpan = document.createElement('span');
        // Add ABCD format and support LaTeX in options
        const optionLetter = String.fromCharCode(65 + idx);
        if (opt && (opt.includes('$') || opt.includes('<'))) {
            textSpan.innerHTML = `<strong>${optionLetter})</strong> ${opt}`;
        } else {
            textSpan.textContent = `${optionLetter}) ${opt}`;
        }
        label.appendChild(textSpan);
        optionsContainer.appendChild(label);
    });
    
    // Trigger MathJax rendering for exam questions
    if (window.MathJax) {
        MathJax.typesetPromise().catch(err => console.log(err));
    }

    syncActions();
    syncNavigator();
}

function syncActions() {
    prevBtn.disabled = currentQuestionIndex === 0;
    
    if (currentQuestionIndex === examQuestionsPool.length - 1) {
        nextBtn.classList.add('hidden');
        submitBtn.classList.remove('hidden');
    } else {
        nextBtn.classList.remove('hidden');
        submitBtn.classList.add('hidden');
    }
}

function navigatePrev() {
    if (currentQuestionIndex > 0) loadQuestion(currentQuestionIndex - 1);
}

function navigateNext() {
    if (currentQuestionIndex < examQuestionsPool.length - 1) loadQuestion(currentQuestionIndex + 1);
}

function renderTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    timerText.textContent = `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function startTimer() {
    let timeLeft = examDuration;
    renderTime(timeLeft);

    timerInterval = setInterval(() => {
        timeLeft--;
        renderTime(timeLeft);
        
        if (timeLeft <= 0) {
            clearInterval(timerInterval);
            finalizeExam();
        }
    }, 1000);
}

function finalizeExam() {
    clearInterval(timerInterval);
    
    // Restore dock and hide quit button
    exitExamMode();
    
    // For mock board - show break screen and move to next section
    if (examMode === 'mockboard') {
        const currentSubject = subjects[currentSection];
        let score = 0;
        
        examQuestionsPool.forEach((q, i) => {
            const uAnsIdx = userAnswers[i];
            if (uAnsIdx === q.correct) score++;
        });
        
        const percentage = Math.round((score / examQuestionsPool.length) * 100);
        
        // Show section break screen
        examContainer.innerHTML = `
            <div class="text-center" style="padding: 4rem 2rem; max-width: 600px; margin: 0 auto;">
                <div style="margin-bottom: 2rem;">
                    <div style="font-size: 0.9rem; color: var(--text-muted); text-transform: uppercase; letter-spacing: 1px; margin-bottom: 0.5rem;">Section Complete</div>
                    <h2 style="font-size: 2rem; margin-bottom: 1rem;">${currentSubject} Section</h2>
                    <div style="font-size: 3rem; font-weight: 800; color: var(--accent); margin: 1.5rem 0;">
                        ${percentage}%
                    </div>
                    <p class="text-muted">Score: ${score} / ${examQuestionsPool.length}</p>
                </div>
                
                <div style="background: var(--card-bg); padding: 2rem; border-radius: var(--radius); margin: 2rem 0; border: 1px solid var(--border);">
                    <p class="text-muted" style="margin-bottom: 1.5rem;">You can rest now. Click below when ready to continue to the next section.</p>
                    <div style="display: grid; gap: 0.75rem;">
                        <div style="font-size: 0.9rem; color: var(--text-muted);">
                            ${currentSection < 3 ? `Continue to <strong>${subjects[currentSection + 1]}</strong>` : 'View Final Results'}
                        </div>
                    </div>
                </div>
                
                <button id="continue-next-section-btn" class="btn btn-primary" style="width: 100%; margin-top: 2rem;">Continue to Next Section</button>
            </div>
        `;
        
        document.getElementById('continue-next-section-btn').addEventListener('click', () => {
            currentSection++;
            loadNextSection();
        });
        
        return;
    }
    
    // Lesson mode - show results and option to return to lessons
    if (examMode === 'lesson' && currentLessonQuiz) {
        triggerFade();
        
        let score = 0;
        examQuestionsPool.forEach((q, i) => {
            const uAnsIdx = userAnswers[i];
            if (uAnsIdx === q.correct) score++;
        });
        
        const percentage = Math.round((score / examQuestionsPool.length) * 100);
        
        const guestMessage = !currentUser ? `
            <div style="background: var(--error)20; border: 2px solid var(--error); border-radius: var(--radius); padding: 1.5rem; margin-bottom: 2rem; text-align: center;">
                <p style="color: var(--error); font-weight: 600; margin: 0 0 0.75rem 0;">⚠️ Results Not Saved</p>
                <p class="text-muted" style="margin: 0 0 1rem 0; font-size: 0.9rem;">You're in guest mode. Log in to save your results and track your progress.</p>
                <button id="lesson-quiz-login-btn" class="btn btn-primary" style="padding: 0.75rem 1.5rem;">Login to Save Results</button>
            </div>
        ` : '';
        
        examContainer.innerHTML = `
            <div class="text-center" style="padding: 4rem 2rem; max-width: 700px; margin: 0 auto;">
                <h2 style="font-size: 2rem; margin-bottom: 0.5rem;">Quiz Complete!</h2>
                <p class="text-muted" style="margin-bottom: 2rem;">${currentLessonQuiz.title}</p>
                
                ${guestMessage}
                
                <div style="font-size: 5rem; font-weight: 800; font-family: var(--font-heading); margin: 2rem 0; color: ${percentage >= 70 ? 'var(--success)' : 'var(--primary)'}; line-height: 1;">
                    ${percentage}%
                </div>
                
                <div style="font-size: 1.1rem; margin-bottom: 3rem;">
                    Score: <strong>${score} / ${examQuestionsPool.length}</strong>
                </div>

                <button id="return-to-lessons-btn" class="btn btn-primary" style="width: 100%; margin-top: 2rem;">Return to Lessons</button>
            </div>
        `;

        // Save to exam history
        const examResult = {
            mode: 'lesson',
            type: currentLessonQuiz.title,
            subject: currentLessonQuiz.subject || 'General',
            score: percentage,
            correct: score,
            total: examQuestionsPool.length,
            timeSpent: 0,
            answers: userAnswers,
            questions: examQuestionsPool
        };
        
        recordExamResult(examResult);
        renderAnalytics();
        
        // Return to lessons button handler
        document.getElementById('return-to-lessons-btn').addEventListener('click', () => {
            const returnSubject = currentLessonQuiz?.subject || activeSubject || null;

            // Reset exam state
            examMode = 'practice';
            currentLessonQuiz = null;
            examQuestionsPool = [];
            userAnswers = [];
            currentQuestionIndex = 0;
            
            // Navigate to Subjects section, then reopen Lessons Studio for the same subject.
            const subjectsNav = document.querySelector('[data-target="subjects"]');
            if (subjectsNav) {
                subjectsNav.click();
            }

            if (returnSubject) {
                openLessonsStudio(returnSubject);
            }
        });
        
        // Add event listener for guest login button
        if (!currentUser) {
            const lessonQuizLoginBtn = document.getElementById('lesson-quiz-login-btn');
            if (lessonQuizLoginBtn) {
                lessonQuizLoginBtn.addEventListener('click', () => {
                    authModal.classList.remove('hidden');
                    loginForm.classList.remove('hidden');
                    registerForm.classList.add('hidden');
                });
            }
        }
        
        return;
    }
    
    // Practice mode - show results as before
    triggerFade();
    
    let score = 0;
    let reviewHTML = '<div class="review-section">';
    
    examQuestionsPool.forEach((q, i) => {
        const uAnsIdx = userAnswers[i];
        const isCorrect = uAnsIdx === q.correct;
        if (isCorrect) score++;
        
        // Build all options with correct one highlighted
        let optionsHTML = '<div style="margin-top: 1rem; display: grid; gap: 0.5rem;">';
        q.options.forEach((opt, optIdx) => {
            const isUserAnswer = optIdx === uAnsIdx;
            const isCorrectAnswer = optIdx === q.correct;
            let bgColor = 'transparent';
            let borderColor = 'var(--border)';
            let textColor = 'var(--text-main)';
            
            if (isCorrectAnswer) {
                bgColor = 'rgba(16, 185, 129, 0.1)';
                borderColor = 'var(--success)';
                textColor = 'var(--success)';
            } else if (isUserAnswer && !isCorrect) {
                bgColor = 'rgba(239, 68, 68, 0.1)';
                borderColor = 'var(--error)';
                textColor = 'var(--error)';
            }
            
            const optionLetter = String.fromCharCode(65 + optIdx);
            const badge = isCorrectAnswer ? '✓ Correct' : isUserAnswer ? '✗ Your answer' : '';
            const optHTML = opt && (opt.includes('$') || opt.includes('<')) ? opt : opt;
            
            optionsHTML += `
                <div style="padding: 0.75rem; background: ${bgColor}; border: 1.5px solid ${borderColor}; border-radius: var(--radius); color: ${textColor};">
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <strong>${optionLetter})</strong>
                        <span style="font-size: 0.75rem; font-weight: 600;">${badge}</span>
                    </div>
                    <div style="margin-top: 0.25rem;">${optHTML}</div>
                </div>
            `;
        });
        optionsHTML += '</div>';
        
        // Support LaTeX in question text
        const questionHTML = q.question && (q.question.includes('$') || q.question.includes('<')) 
            ? q.question 
            : q.question;
        
        reviewHTML += `
            <div class="review-item" style="border-color: ${isCorrect ? 'var(--border)' : 'var(--error)'}">
                <p style="font-weight: 600; color: var(--text-main)">Question ${i + 1}: ${questionHTML}</p>
                ${optionsHTML}
            </div>
        `;
    });
    reviewHTML += '</div>';

    const percentage = Math.round((score / examQuestionsPool.length) * 100);
    
    const guestMessage = !currentUser ? `
        <div style="background: var(--error)20; border: 2px solid var(--error); border-radius: var(--radius); padding: 1.5rem; margin-bottom: 2rem; text-align: center;">
            <p style="color: var(--error); font-weight: 600; margin: 0 0 0.75rem 0;">⚠️ Results Not Saved</p>
            <p class="text-muted" style="margin: 0 0 1rem 0; font-size: 0.9rem;">You're in guest mode. Log in to save your results and track your progress.</p>
            <button id="save-results-login-btn" class="btn btn-primary" style="padding: 0.75rem 1.5rem;">Login to Save Results</button>
        </div>
    ` : '';
    
    examContainer.innerHTML = `
        <!-- Main Results Content -->
        <div class="text-center" style="padding: 2rem; max-width: 700px; margin: 0 auto;">
            <h2 style="font-size: 2rem; margin-bottom: 0.5rem;">Simulation Finalized</h2>
            <p class="text-muted">Review your performance diagnostics below.</p>
            
            ${guestMessage}
            
            <div style="font-size: 5rem; font-weight: 800; font-family: var(--font-heading); margin: 2rem 0; color: ${percentage >= 70 ? 'var(--success)' : 'var(--primary)'}; line-height: 1;">
                ${percentage}%
            </div>
            
            <div style="font-size: 1.1rem; margin-bottom: 3rem;">
                Successful checks: <strong>${score} / ${examQuestionsPool.length}</strong>
            </div>

            <div style="max-height: 400px; overflow-y: auto; text-align: left; padding-right: 1rem; border-top: 1px solid var(--border); padding-top: 2rem;">
                <h4 style="margin-bottom: 1.5rem; color: var(--text-muted); text-transform: uppercase;">Detailed Feedback</h4>
                ${reviewHTML}
            </div>

            <button class="btn btn-primary" onclick="location.reload()" style="margin-top: 3rem; width: 100%;">Acknowledge & Return to Dashboard</button>
        </div>
    `;

    // Trigger MathJax rendering for exam results
    if (window.MathJax) {
        MathJax.typesetPromise().catch(err => console.log(err));
    }

    // Save to exam history
    const examResult = {
        mode: 'practice',
        type: selectedCourseDataForExam.title,
        subject: selectedCourseDataForExam.moduleName,
        score: percentage,
        correct: score,
        total: examQuestionsPool.length,
        timeSpent: 0, // Can track if we add timer tracking
        answers: userAnswers,
        questions: examQuestionsPool
    };
    
    recordExamResult(examResult);
    renderAnalytics();
    
    // Add event listener for guest login button
    if (!currentUser) {
        const saveResultsLoginBtn = document.getElementById('save-results-login-btn');
        if (saveResultsLoginBtn) {
            saveResultsLoginBtn.addEventListener('click', () => {
                authModal.classList.remove('hidden');
                loginForm.classList.remove('hidden');
                registerForm.classList.add('hidden');
            });
        }
    }

    // Search is now handled via the modal
}

function displayMockBoardResults(scores, weightedScore) {
    let resultsHTML = '<div class="review-section" style="margin-bottom: 2rem;">';
    
    subjects.forEach(subject => {
        const data = scores[subject];
        resultsHTML += `
            <div class="review-item" style="border-color: var(--border);">
                <p style="font-weight: 600; color: var(--text-main)>${subject}</p>
                <div style="font-size: 0.95rem; color: var(--accent); font-weight: 700;">
                    ${data.percentage.toFixed(1)}% (${data.correct}/${data.total})
                </div>
            </div>
        `;
    });
    
    resultsHTML += '</div>';
    
    const guestMessage = !currentUser ? `
        <div style="background: var(--error)20; border: 2px solid var(--error); border-radius: var(--radius); padding: 1.5rem; margin-bottom: 2rem; text-align: center;">
            <p style="color: var(--error); font-weight: 600; margin: 0 0 0.75rem 0;">⚠️ Results Not Saved</p>
            <p class="text-muted" style="margin: 0 0 1rem 0; font-size: 0.9rem;">You're in guest mode. Log in to save your results and track your progress.</p>
            <button id="save-mockboard-results-login-btn" class="btn btn-primary" style="padding: 0.75rem 1.5rem;">Login to Save Results</button>
        </div>
    ` : '';
    
    examContainer.innerHTML = `
        <!-- Main Results Content -->
        <div class="text-center" style="padding: 2rem; max-width: 700px; margin: 0 auto;">
            <h2 style="font-size: 2rem; margin-bottom: 0.5rem;">Mock Board Complete</h2>
            <p class="text-muted">Board Exam Simulation Results</p>
            
            ${guestMessage}
            
            <div style="font-size: 4rem; font-weight: 800; margin: 2rem 0; color: var(--accent); line-height: 1;">
                ${weightedScore.toFixed(1)}%
            </div>
            
            <p style="font-size: 1rem; color: var(--text-muted); margin-bottom: 2rem;">
                <strong>Weighted Overall Score</strong>
            </p>
            
            <div style="background: var(--card-bg); padding: 2rem; border-radius: var(--radius); border: 1px solid var(--border); text-align: left; margin-bottom: 2rem;">
                <h4 style="margin-bottom: 1.5rem; color: var(--text-main); text-transform: uppercase; font-size: 0.9rem;">Subject Breakdown</h4>
                ${resultsHTML}
                <div style="border-top: 1px solid var(--border); padding-top: 1rem; margin-top: 1rem; font-size: 0.85rem; color: var(--text-muted);">
                    <p>Math: 20% | Electronics: 30% | GEAS: 20% | EST: 30%</p>
                </div>
            </div>

            <button class="btn btn-primary" onclick="location.reload()" style="margin-top: 2rem; width: 100%;">Return to Dashboard</button>
        </div>
    `;
    
    // Trigger MathJax rendering for mock board results
    if (window.MathJax) {
        MathJax.typesetPromise().catch(err => console.log(err));
    }
    
    // Add event listener for guest login button on mock board results
    if (!currentUser) {
        const saveMockboardResultsLoginBtn = document.getElementById('save-mockboard-results-login-btn');
        if (saveMockboardResultsLoginBtn) {
            saveMockboardResultsLoginBtn.addEventListener('click', () => {
                authModal.classList.remove('hidden');
                loginForm.classList.remove('hidden');
                registerForm.classList.add('hidden');
            });
        }
    }

    // Search is now handled via the modal
}

// --- Analytics (Progress Logic) ---
function recordExamResult(examData) {
    let history = JSON.parse(localStorage.getItem(getUserHistoryKey())) || [];
    
    const exam = {
        id: Date.now(),
        date: new Date().toISOString(),
        ...examData
    };
    
    history.push(exam);
    console.log('📊 Recording exam result:', { mode: examData.mode, score: examData.score, total: examData.total });
    saveExamHistory(history); // Call the async wrapper to save to Firebase
    
    // Also update legacy metrics for backward compatibility
    let metrics = JSON.parse(localStorage.getItem(getUserMetricsKey())) || { iterations: 0, aggregateScore: 0 };
    metrics.iterations += 1;
    metrics.aggregateScore += (examData.score || 0);
    saveMetrics(metrics);
    
    // Check for achievements if logged in
    if (currentUser && currentUserProfile) {
        checkAndAwardAchievements(currentUserProfile, history);
    }
}

function commitProgress(latestScore) {
    let metrics = JSON.parse(localStorage.getItem(getUserMetricsKey())) || { iterations: 0, aggregateScore: 0 };
    metrics.iterations += 1;
    metrics.aggregateScore += latestScore;
    saveMetrics(metrics);
}

function renderExamHistory() {
    const history = JSON.parse(localStorage.getItem(getUserHistoryKey())) || [];
    const historyList = document.getElementById('exam-history-list');
    const emptyState = document.getElementById('exam-history-empty');
    
    if (history.length === 0) {
        historyList.innerHTML = '';
        emptyState.classList.remove('hidden');
        return;
    }
    
    emptyState.classList.add('hidden');
    
    // Sort by date descending (newest first)
    const sorted = [...history].sort((a, b) => new Date(b.date) - new Date(a.date));
    
    historyList.innerHTML = sorted.map((exam, idx) => {
        const date = new Date(exam.date).toLocaleDateString('en-US', { 
            month: 'short', 
            day: 'numeric', 
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
        
        const scoreColor = exam.score >= 70 ? 'var(--success)' : exam.score >= 50 ? 'var(--accent)' : 'var(--error)';
        const examType = exam.mode === 'mockboard' ? 'Mock Board' : exam.type;
        const score = Math.round(exam.score);
        
        return `
            <tr style="border-bottom: 1px solid var(--border); transition: background 0.2s;">
                <td style="padding: 1rem; color: var(--text-main);">${date}</td>
                <td style="padding: 1rem; color: var(--text-muted);">${examType}</td>
                <td style="padding: 1rem; color: ${scoreColor}; font-weight: 600;">${score}%</td>
                <td style="padding: 1rem; text-align: center;">
                    <button class="view-exam-result-btn" data-exam-id="${exam.id}" style="padding: 0.4rem 0.8rem; font-size: 0.85rem; background: var(--primary); color: white; border: none; border-radius: 4px; cursor: pointer; transition: opacity 0.2s;">
                        View
                    </button>
                </td>
            </tr>
        `;
    }).join('');
    
    // Add event listeners to view buttons
    document.querySelectorAll('.view-exam-result-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const examId = parseInt(e.target.getAttribute('data-exam-id'));
            viewExamResult(examId);
        });
    });
}

function viewExamResult(examId) {
    const history = JSON.parse(localStorage.getItem(getUserHistoryKey())) || [];
    const exam = history.find(e => e.id === examId);
    
    if (!exam) {
        alert('Exam not found');
        return;
    }
    
    // Display exam result modal
    if (exam.mode === 'practice') {
        displayPracticeExamReview(exam);
    } else {
        displayMockBoardReview(exam);
    }
}

function displayPracticeExamReview(exam) {
    let reviewHTML = '<div class="review-section">';
    
    exam.questions.forEach((q, i) => {
        const uAnsIdx = exam.answers[i];
        const isCorrect = uAnsIdx === q.correct;
        
        reviewHTML += `
            <div class="review-item" style="border-color: ${isCorrect ? 'var(--border)' : 'var(--error)'}">
                <p style="font-weight: 600; color: var(--text-main)">Question ${i + 1}: ${q.question}</p>
                <div style="font-size: 0.9rem; margin-top: 0.5rem; display: grid; gap: 0.25rem;">
                    <div style="color: ${isCorrect ? 'var(--success)' : 'var(--error)'}">
                        Your Answer: ${uAnsIdx !== null ? q.options[uAnsIdx] : 'No Answer'}
                    </div>
                    ${!isCorrect ? `<div style="color: var(--success)">Correct: ${q.options[q.correct]}</div>` : ''}
                </div>
            </div>
        `;
    });
    reviewHTML += '</div>';
    
    const date = new Date(exam.date).toLocaleDateString('en-US', { 
        month: 'long', 
        day: 'numeric', 
        year: 'numeric'
    });
    
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 700px; max-height: 80vh; overflow-y: auto;">
            <h3 style="font-size: 1.5rem; margin-bottom: 0.5rem; color: var(--text-main);">Exam Review</h3>
            <p class="text-muted" style="margin-bottom: 1.5rem; font-size: 0.9rem;">
                ${exam.type} • ${date} • Score: <strong>${Math.round(exam.score)}%</strong>
            </p>
            
            <div style="max-height: 400px; overflow-y: auto; margin-bottom: 2rem;">
                ${reviewHTML}
            </div>
            
            <div style="display: flex; justify-content: flex-end; gap: 1rem;">
                <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove();">Close</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
}

function displayMockBoardReview(exam) {
    const date = new Date(exam.date).toLocaleDateString('en-US', { 
        month: 'long', 
        day: 'numeric', 
        year: 'numeric'
    });
    
    let scoresHTML = '';
    Object.entries(exam.subjectScores).forEach(([subject, data]) => {
        scoresHTML += `
            <div style="padding: 0.75rem; background: var(--bg-alt); border-radius: 4px; display: flex; justify-content: space-between;">
                <span>${subject}</span>
                <strong>${data.percentage.toFixed(1)}% (${data.correct}/${data.total})</strong>
            </div>
        `;
    });
    
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.innerHTML = `
        <div class="modal-content" style="max-width: 600px;">
            <h3 style="font-size: 1.5rem; margin-bottom: 0.5rem; color: var(--text-main);">Mock Board Review</h3>
            <p class="text-muted" style="margin-bottom: 1.5rem; font-size: 0.9rem;">${date}</p>
            
            <div style="background: var(--card-bg); padding: 2rem; border-radius: var(--radius); border: 1px solid var(--border); margin-bottom: 2rem; text-align: center;">
                <div style="font-size: 3rem; font-weight: 800; color: var(--accent); margin-bottom: 0.5rem;">
                    ${exam.weightedScore.toFixed(1)}%
                </div>
                <p class="text-muted">Weighted Overall Score</p>
            </div>
            
            <div style="background: var(--card-bg); padding: 1.5rem; border-radius: var(--radius); border: 1px solid var(--border); margin-bottom: 2rem;">
                <h4 style="margin-bottom: 1rem; color: var(--text-main);">Subject Breakdown</h4>
                <div style="display: flex; flex-direction: column; gap: 0.75rem;">
                    ${scoresHTML}
                </div>
            </div>
            
            <div style="display: flex; justify-content: flex-end; gap: 1rem;">
                <button class="btn btn-secondary" onclick="this.closest('.modal-overlay').remove();">Close</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
}

function renderAnalytics() {
    const metrics = JSON.parse(localStorage.getItem(getUserMetricsKey()));
    if (!metrics) {
        renderExamHistory(); // Still render exam history even if no metrics
        return;
    }

    let avg = Math.round(metrics.aggregateScore / metrics.iterations);
    
    document.getElementById('quizzes-completed').textContent = metrics.iterations;
    document.getElementById('average-score').innerHTML = `${avg}<span>%</span>`;
    
    // Animate progress bar fill width
    setTimeout(() => {
        document.getElementById('progress-bar').style.width = `${avg}%`;
    }, 500);
    
    // Render exam history
    renderExamHistory();
}

// --- Performance Trends Charts ---
let performanceCharts = {
    trendChart: null,
    subjectChart: null,
    comparisonChart: null
};

function getChartColors(theme) {
    const computedStyle = getComputedStyle(document.documentElement);
    return {
        primary: computedStyle.getPropertyValue('--primary').trim(),
        accent: computedStyle.getPropertyValue('--accent').trim(),
        success: computedStyle.getPropertyValue('--success').trim(),
        error: computedStyle.getPropertyValue('--error').trim(),
        text: computedStyle.getPropertyValue('--text-main').trim(),
        gridColor: computedStyle.getPropertyValue('--border').trim(),
    };
}

function renderPerformanceTrends() {
    const history = JSON.parse(localStorage.getItem(getUserHistoryKey())) || [];
    
    if (history.length > 0) {
        renderPerformanceTrendChart(history, 'all');
    }
    
    // Only render subject and comparison charts if we have mock board data
    const mockBoardExams = history.filter(e => e.mode === 'mockboard');
    if (mockBoardExams.length > 0) {
        renderSubjectPerformanceChart(mockBoardExams);
        renderExamTypeComparisonChart(history);
    }
}

function renderPerformanceTrendChart(history, filterType = 'all') {
    const ctx = document.getElementById('performanceTrendChart');
    if (!ctx) return;
    
    // Filter history based on type
    let filteredHistory = history;
    if (filterType === 'practice') {
        filteredHistory = history.filter(e => e.mode !== 'mockboard');
    } else if (filterType === 'board') {
        filteredHistory = history.filter(e => e.mode === 'mockboard');
    }
    
    // Sort by date
    filteredHistory = [...filteredHistory].sort((a, b) => new Date(a.date) - new Date(b.date));
    
    if (filteredHistory.length === 0) {
        ctx.style.opacity = '0.5';
        return;
    }
    
    ctx.style.opacity = '1';
    
    const labels = filteredHistory.map((e, idx) => {
        const date = new Date(e.date);
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    });
    
    const data = filteredHistory.map(e => e.score);
    
    const colors = getChartColors();
    
    // Destroy previous chart if exists
    if (performanceCharts.trendChart) {
        performanceCharts.trendChart.destroy();
    }
    
    performanceCharts.trendChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Score',
                data: data,
                borderColor: colors.primary,
                backgroundColor: colors.primary + '15',
                borderWidth: 2.5,
                fill: true,
                tension: 0.4,
                pointRadius: 5,
                pointBackgroundColor: colors.primary,
                pointBorderColor: '#fff',
                pointBorderWidth: 2,
                pointHoverRadius: 7,
                spanGaps: false
            },
            {
                label: 'Board Readiness (70%)',
                type: 'line',
                data: new Array(labels.length).fill(70),
                borderColor: colors.success,
                borderDash: [5, 5],
                borderWidth: 2,
                fill: false,
                pointRadius: 0,
                tension: 0
            }],
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                intersect: false,
                mode: 'index'
            },
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: colors.text,
                        padding: 20,
                        font: {
                            size: 12,
                            weight: 500
                        },
                        boxWidth: 12,
                        boxHeight: 12,
                        usePointStyle: true,
                        pointStyle: 'circle'
                    }
                },
                tooltip: {
                    enabled: true,
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    padding: 12,
                    titleColor: '#fff',
                    bodyColor: '#fff',
                    borderColor: colors.primary,
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            if (context.datasetIndex === 0) {
                                return `Score: ${context.parsed.y.toFixed(1)}%`;
                            } else {
                                return 'Board Readiness Threshold';
                            }
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        color: colors.text,
                        font: {
                            size: 11
                        },
                        callback: function(value) {
                            return value + '%';
                        }
                    },
                    grid: {
                        color: colors.gridColor + '40',
                        drawBorder: true,
                        borderColor: colors.gridColor
                    }
                },
                x: {
                    ticks: {
                        color: colors.text,
                        font: {
                            size: 11
                        }
                    },
                    grid: {
                        display: false,
                        drawBorder: true,
                        borderColor: colors.gridColor
                    }
                }
            }
        }
    });
}

function renderSubjectPerformanceChart(mockBoardExams) {
    const ctx = document.getElementById('subjectPerformanceChart');
    if (!ctx) return;
    
    const subjects = ['Mathematics', 'Electronics', 'GEAS', 'EST'];
    const subjectAverages = {};
    
    subjects.forEach(subject => {
        const scores = mockBoardExams
            .filter(e => e.subjectScores && e.subjectScores[subject])
            .map(e => e.subjectScores[subject].percentage);
        
        subjectAverages[subject] = scores.length > 0 
            ? scores.reduce((a, b) => a + b, 0) / scores.length 
            : 0;
    });
    
    const colors = getChartColors();
    const barColors = [
        colors.primary,
        colors.accent,
        colors.success,
        '#f59e0b'
    ];
    
    // Destroy previous chart if exists
    if (performanceCharts.subjectChart) {
        performanceCharts.subjectChart.destroy();
    }
    
    performanceCharts.subjectChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: subjects,
            datasets: [{
                label: 'Average Score',
                data: subjects.map(s => subjectAverages[s]),
                backgroundColor: barColors,
                borderColor: barColors,
                borderWidth: 0,
                borderRadius: 6,
                barpercentage: 0.7,
                categorypercentage: 0.8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            indexAxis: 'y',
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    enabled: true,
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    padding: 12,
                    titleColor: '#fff',
                    bodyColor: '#fff',
                    borderColor: colors.primary,
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            return `${context.parsed.x.toFixed(1)}%`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    max: 100,
                    ticks: {
                        color: colors.text,
                        font: {
                            size: 11
                        },
                        callback: function(value) {
                            return value + '%';
                        }
                    },
                    grid: {
                        color: colors.gridColor + '40',
                        drawBorder: true,
                        borderColor: colors.gridColor
                    }
                },
                y: {
                    ticks: {
                        color: colors.text,
                        font: {
                            size: 12,
                            weight: 500
                        }
                    },
                    grid: {
                        display: false,
                        drawBorder: true,
                        borderColor: colors.gridColor
                    }
                }
            }
        }
    });
}

function renderExamTypeComparisonChart(history) {
    const ctx = document.getElementById('examTypeComparisonChart');
    if (!ctx) return;
    
    const practiceExams = history.filter(e => e.mode !== 'mockboard');
    const boardExams = history.filter(e => e.mode === 'mockboard');
    
    const practiceAvg = practiceExams.length > 0 
        ? practiceExams.reduce((sum, e) => sum + e.score, 0) / practiceExams.length 
        : 0;
    
    const boardAvg = boardExams.length > 0 
        ? boardExams.reduce((sum, e) => sum + e.score, 0) / boardExams.length 
        : 0;
    
    const colors = getChartColors();
    
    // Destroy previous chart if exists
    if (performanceCharts.comparisonChart) {
        performanceCharts.comparisonChart.destroy();
    }
    
    performanceCharts.comparisonChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: [`Practice (${practiceExams.length})`, `Mock Board (${boardExams.length})`],
            datasets: [{
                data: [practiceAvg, boardAvg],
                backgroundColor: [colors.primary, colors.accent],
                borderColor: 'var(--card-bg)',
                borderWidth: 3
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    position: 'bottom',
                    labels: {
                        color: colors.text,
                        padding: 15,
                        font: {
                            size: 12,
                            weight: 500
                        },
                        boxWidth: 12,
                        boxHeight: 12,
                        usePointStyle: true,
                        pointStyle: 'circle'
                    }
                },
                tooltip: {
                    enabled: true,
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                    padding: 12,
                    titleColor: '#fff',
                    bodyColor: '#fff',
                    borderColor: colors.primary,
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            return `Average: ${context.parsed.toFixed(1)}%`;
                        }
                    }
                }
            }
        }
    });
}

function initializeTrendFilters() {
    const filterButtons = document.querySelectorAll('.btn-small-trend');
    const history = JSON.parse(localStorage.getItem(getUserHistoryKey())) || [];
    
    if (filterButtons.length === 0 || history.length === 0) return;
    
    filterButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            // Remove active class from all buttons
            filterButtons.forEach(b => {
                b.style.background = 'transparent';
                b.style.color = 'var(--text-main)';
                b.style.borderColor = 'var(--border)';
            });
            
            // Add active class to clicked button
            btn.style.background = 'var(--primary)';
            btn.style.color = 'white';
            btn.style.borderColor = 'var(--primary)';
            
            // Get filter type
            const filterId = btn.id;
            let filterType = 'all';
            if (filterId === 'trend-filter-practice') filterType = 'practice';
            if (filterId === 'trend-filter-board') filterType = 'board';
            
            // Re-render chart with filter
            renderPerformanceTrendChart(history, filterType);
        });
    });
}

// --- User Profile Page ---
function renderProfilePage() {
    if (!currentUser || !currentUserProfile) {
        const profileSection = document.getElementById('profile');
        if (profileSection) {
            profileSection.innerHTML = '<div class="section"><div class="container"><p class="text-muted">Please log in to view your profile.</p></div></div>';
        }
        return;
    }
    
    const user = currentUserProfile;
    const prefs = user.preferences || {};
    const stats = user.stats || {};
    
    // Fill in profile data with null checks
    const profileNameEl = document.getElementById('profile-name');
    if (profileNameEl) profileNameEl.value = currentUser.name;
    
    const profileEmailEl = document.getElementById('profile-email');
    if (profileEmailEl) profileEmailEl.value = currentUser.email;
    
    const profileMemberEl = document.getElementById('profile-member-since');
    if (profileMemberEl) profileMemberEl.textContent = new Date(user.createdAt).toLocaleDateString('en-US', { 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
    });
    
    const profileFocusEl = document.getElementById('profile-focus-area');
    if (profileFocusEl) profileFocusEl.value = prefs.focusArea || 'balanced';
    
    const profileDiffEl = document.getElementById('profile-difficulty');
    if (profileDiffEl) profileDiffEl.value = prefs.difficulty || 'mixed';
    
    const profileGoalEl = document.getElementById('profile-daily-goal');
    if (profileGoalEl) profileGoalEl.value = prefs.dailyGoal || 60;
    
    // Update stats
    const history = JSON.parse(localStorage.getItem(getUserHistoryKey())) || [];
    const totalExams = history.length;
    const avgScore = totalExams > 0 ? Math.round(history.reduce((sum, e) => sum + e.score, 0) / totalExams) : 0;
    const bestScore = totalExams > 0 ? Math.max(...history.map(e => e.score)) : 0;
    
    const totalExamsEl = document.getElementById('stats-total-exams');
    if (totalExamsEl) totalExamsEl.textContent = totalExams;
    
    const avgScoreEl = document.getElementById('stats-avg-score');
    if (avgScoreEl) avgScoreEl.textContent = avgScore + '%';
    
    const bestScoreEl = document.getElementById('stats-best-score');
    if (bestScoreEl) bestScoreEl.textContent = Math.round(bestScore) + '%';
    
    const streakEl = document.getElementById('stats-streak');
    if (streakEl) streakEl.textContent = stats.streakDays || 0;
    
    // Render achievements
    renderAchievements(user, history);
}

function renderAchievements(user, history) {
    const achievementsGrid = document.getElementById('achievements-grid');
    if (!achievementsGrid) return; // Guard if element doesn't exist
    
    achievementsGrid.innerHTML = '';
    
    const unlockedAchievements = user.achievements || [];
    
    Object.entries(ACHIEVEMENTS).forEach(([key, achievement]) => {
        const isUnlocked = unlockedAchievements.includes(key);
        const card = document.createElement('div');
        card.className = 'card';
        card.style.cssText = `
            padding: 1.5rem;
            text-align: center;
            border: 1px solid var(--border);
            opacity: ${isUnlocked ? '1' : '0.5'};
            transition: all 0.2s;
            cursor: ${isUnlocked ? 'default' : 'not-allowed'};
        `;
        
        card.innerHTML = `
            <div style="font-size: 3rem; margin-bottom: 0.5rem;">${achievement.icon}</div>
            <h4 style="color: var(--text-main); margin: 0.5rem 0; font-size: 0.95rem;">${achievement.name}</h4>
            <p class="text-muted" style="font-size: 0.8rem; margin: 0.25rem 0;">${achievement.description}</p>
            <div style="margin-top: 0.75rem; font-weight: 600; color: ${isUnlocked ? 'var(--success)' : 'var(--text-muted)'}">
                ${isUnlocked ? '✓ Unlocked' : 'Locked'}
            </div>
        `;
        
        achievementsGrid.appendChild(card);
    });
}

function checkAndAwardAchievements(user, history) {
    let newAchievements = [];
    const unlockedAchievements = user.achievements || [];
    
    // First exam
    if (history.length === 1 && !unlockedAchievements.includes('first_exam')) {
        newAchievements.push('first_exam');
    }
    
    // 10 exams
    if (history.length >= 10 && !unlockedAchievements.includes('ten_exams')) {
        newAchievements.push('ten_exams');
    }
    
    // 50 exams
    if (history.length >= 50 && !unlockedAchievements.includes('fifty_exams')) {
        newAchievements.push('fifty_exams');
    }
    
    // Perfect score
    if (history.some(e => e.score === 100) && !unlockedAchievements.includes('perfect_score')) {
        newAchievements.push('perfect_score');
    }
    
    // 70% average
    const avgScore = history.reduce((sum, e) => sum + e.score, 0) / history.length;
    if (avgScore >= 70 && !unlockedAchievements.includes('seventy_avg')) {
        newAchievements.push('seventy_avg');
    }
    
    // All subjects 70%+ (for mock board exams)
    const mockBoardExams = history.filter(e => e.mode === 'mockboard');
    if (mockBoardExams.length > 0) {
        const allSubjects70 = mockBoardExams.every(e => {
            return Object.values(e.subjectScores || {}).every(s => s.percentage >= 70);
        });
        if (allSubjects70 && !unlockedAchievements.includes('all_subjects_70')) {
            newAchievements.push('all_subjects_70');
        }
    }
    
    // Add new achievements
    if (newAchievements.length > 0) {
        user.achievements = [...unlockedAchievements, ...newAchievements];
        currentUserProfile = user;
        if (currentUser && db) {
            saveUserToFirestore(currentUser.id, user).catch(err => console.warn('Failed to save achievements:', err));
        }
    }
    
    return newAchievements;
}

// Profile page event listeners
const profileSaveBtn = document.getElementById('profile-save-btn');
profileSaveBtn.addEventListener('click', () => {
    if (!currentUser || !currentUserProfile) return;
    
    const user = currentUserProfile;
    user.preferences = {
        focusArea: document.getElementById('profile-focus-area').value,
        difficulty: document.getElementById('profile-difficulty').value,
        dailyGoal: parseInt(document.getElementById('profile-daily-goal').value) || 60
    };
    
    currentUserProfile = user;
    if (currentUser && db) {
        saveUserToFirestore(currentUser.id, user).catch(err => console.warn('Failed to save preferences:', err));
    }
    
    alert('Preferences saved successfully!');
});

// ===== ADMIN SYSTEM FUNCTIONS =====

// Refresh eceDB from current user's localStorage
function refreshEceDB() {
    const userDataKey = getUserDataKey();
    const freshData = JSON.parse(localStorage.getItem(userDataKey));
    if (freshData) {
        eceDB = freshData;
        
        // Ensure all questions have IDs (for backward compatibility)
        for (const subject in eceDB) {
            for (const course of eceDB[subject].courses || []) {
                for (const question of course.questions || []) {
                    if (!question.id) {
                        question.id = "q_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
                    }
                }
            }
        }
        
        console.log('🔄 eceDB refreshed from localStorage:', { userDataKey, totalQuestions: Object.values(eceDB).reduce((sum, s) => sum + (s.courses?.reduce((cs, c) => cs + (c.questions?.length || 0), 0) || 0), 0) });
    } else {
        console.warn('⚠️ No exam data found for user:', userDataKey);
    }
}

// Update question visibility (public/private)
async function updateQuestionVisibility(questionId, visibility, assignedToUsers = []) {
    console.log(`🔐 Updating question ${questionId} visibility to: ${visibility}`, assignedToUsers);
    
    if (!currentUser || !isAdmin) {
        showNotification('Only admins can update question visibility', 'error');
        return;
    }
    
    // Find and update the question in eceDB
    let found = false;
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            for (const question of course.questions || []) {
                if (question.id === questionId) {
                    question.visibility = visibility;
                    question.assignedTo = visibility === 'private' ? assignedToUsers : [];
                    found = true;
                    break;
                }
            }
            if (found) break;
        }
        if (found) break;
    }
    
    if (found) {
        // Save to localStorage
        saveExamData(eceDB);
        // Save to Firebase
        await saveUserDataToFirestore(currentUser.id, eceDB);
        showNotification(`Question visibility updated to ${visibility}`, 'success');
        console.log(`✅ Question ${questionId} visibility updated`);
        renderAdminDashboard();
    } else {
        showNotification('Question not found', 'error');
    }
}

// Assign question to specific users
async function assignQuestionToUsers(questionId, userIds) {
    console.log(`👥 Assigning question ${questionId} to users:`, userIds);
    
    if (!currentUser || !isAdmin) {
        showNotification('Only admins can assign questions', 'error');
        return;
    }
    
    // Find and update the question
    let found = false;
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            for (const question of course.questions || []) {
                if (question.id === questionId) {
                    question.assignedTo = userIds;
                    question.visibility = userIds.length > 0 ? 'private' : 'public';
                    found = true;
                    break;
                }
            }
            if (found) break;
        }
        if (found) break;
    }
    
    if (found) {
        saveExamData(eceDB);
        await saveUserDataToFirestore(currentUser.id, eceDB);
        showNotification(`Question assigned to ${userIds.length} user(s)`, 'success');
        renderAdminDashboard();
    }
}

// Render admin dashboard
function renderAdminDashboard() {
    if (!isAdmin) {
        console.log('❌ User is not admin, skipping admin dashboard render');
        return;
    }
    
    // Refresh data first
    refreshEceDB();
    
    console.log('📊 Rendering admin dashboard...', { isAdmin, eceDB });
    
    // Update statistics
    let totalQuestions = 0;
    let publicQuestions = 0;
    let privateQuestions = 0;
    
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            for (const question of course.questions || []) {
                totalQuestions++;
                if (question.visibility === 'public' || !question.visibility) {
                    publicQuestions++;
                } else if (question.visibility === 'private') {
                    privateQuestions++;
                }
            }
        }
    }
    
    document.getElementById('admin-stats-total').textContent = totalQuestions;
    document.getElementById('admin-stats-public').textContent = publicQuestions;
    document.getElementById('admin-stats-private').textContent = privateQuestions;
    // Count unique users - for now, just count all users
    const uniqueUsers = Object.keys(allUsers).length;
    document.getElementById('admin-stats-users').textContent = uniqueUsers;
    
    // Render courses table (not questions)
    const tbody = document.getElementById('admin-questions-tbody');
    if (!tbody) return;
    
    // Get filter values
    const selectedSubject = document.getElementById('admin-filter-subject').value;
    const selectedVisibility = document.getElementById('admin-filter-visibility').value;
    
    tbody.innerHTML = '';
    
    let hasCourses = false;
    for (const subject in eceDB) {
        // Skip subject if filter is applied and doesn't match
        if (selectedSubject && subject !== selectedSubject) continue;
        
        for (const course of eceDB[subject].courses || []) {
            // Determine course visibility based on its questions
            let hasPrivate = false;
            let hasPublic = false;
            let totalUsers = new Set();
            
            for (const question of course.questions || []) {
                const visibility = question.visibility || 'public';
                if (visibility === 'public') {
                    hasPublic = true;
                } else {
                    hasPrivate = true;
                    if (question.assignedTo) {
                        question.assignedTo.forEach(u => totalUsers.add(u));
                    }
                }
            }
            
            // Determine overall course visibility
            let courseVisibility = 'public';
            if (hasPrivate && !hasPublic) {
                courseVisibility = 'private';
            } else if (hasPrivate && hasPublic) {
                courseVisibility = 'mixed';
            }
            
            // Skip course if visibility filter is applied and doesn't match
            if (selectedVisibility && courseVisibility !== selectedVisibility) continue;
            
            hasCourses = true;
            
            let visibilityBadge;
            if (courseVisibility === 'public') {
                visibilityBadge = '🌐 Public';
            } else if (courseVisibility === 'private') {
                visibilityBadge = `🔒 Private (${totalUsers.size} users)`;
            } else {
                visibilityBadge = `🔀 Mixed (${totalUsers.size} users)`;
            }
            
            const row = document.createElement('tr');
            row.style.borderBottom = '1px solid var(--border)';
            row.innerHTML = `
                <td style="padding: 1rem; max-width: 300px; overflow: hidden; text-overflow: ellipsis;"><strong>${course.title}</strong> <br><span style="font-size:0.85rem; color:var(--text-muted);">${(course.questions || []).length} questions</span></td>
                <td style="padding: 1rem;">${subject}</td>
                <td style="padding: 1rem; text-align: center;">${visibilityBadge}</td>
                <td style="padding: 1rem; text-align: center;">
                    <button class="admin-btn-manage-course" data-course-id="${course.id}" data-subject="${subject}" style="padding: 0.5rem 1rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; font-size: 0.85rem; margin-right: 0.5rem;">Manage</button>
                    <button class="admin-btn-delete-course" data-course-id="${course.id}" data-subject="${subject}" style="padding: 0.5rem 1rem; background: var(--error); color: white; border: none; border-radius: var(--radius); cursor: pointer; font-size: 0.85rem;">Delete</button>
                </td>
            `;
            tbody.appendChild(row);
        }
    }
    
    if (!hasCourses) {
        tbody.innerHTML = '<tr style="border-bottom: 1px solid var(--border);"><td colspan="4" style="padding: 2rem; text-align: center; color: var(--text-muted);">No courses match your filters.</td></tr>';
    }
    
    // Attach event listeners for manage buttons (manage ALL questions in the course)
    document.querySelectorAll('.admin-btn-manage-course').forEach(btn => {
        btn.addEventListener('click', () => {
            const courseId = btn.dataset.courseId;
            const subject = btn.dataset.subject;
            showCourseManageModal(courseId, subject);
        });
    });
    
    // Attach event listeners for delete buttons
    document.querySelectorAll('.admin-btn-delete-course').forEach(btn => {
        btn.addEventListener('click', () => {
            const courseId = btn.dataset.courseId;
            const subject = btn.dataset.subject;
            const course = eceDB[subject].courses.find(c => c.id === courseId);
            if (course && confirm(`Are you sure you want to delete "${course.title}" and all its questions?`)) {
                const courseIndex = eceDB[subject].courses.findIndex(c => c.id === courseId);
                if (courseIndex > -1) {
                    eceDB[subject].courses.splice(courseIndex, 1);
                    saveExamData(eceDB);
                    if (currentUser) {
                        saveUserDataToFirestore(currentUser.id, eceDB);
                    }
                    showNotification(`Course "${course.title}" deleted`, 'success');
                    renderAdminDashboard();
                }
            }
        });
    });
    
    // Render lessons table
    const lessonsTableBody = document.getElementById('admin-lessons-tbody');
    if (lessonsTableBody) {
        const lessonsSubjectFilter = document.getElementById('admin-lessons-filter-subject').value;
        const lessonsVisibilityFilter = document.getElementById('admin-lessons-filter-visibility').value;
        
        lessonsTableBody.innerHTML = '';
        
        // Fetch lessons from Firebase
        if (currentUser && db) {
            db.collection('examData').doc(currentUser.id).get().then(doc => {
                if (doc.exists) {
                    const adminData = doc.data();
                    let hasLessons = false;
                    
                    for (const subject in adminData) {
                        // Skip if subject filter is applied and doesn't match
                        if (lessonsSubjectFilter && subject !== lessonsSubjectFilter) continue;
                        
                        if (adminData[subject] && adminData[subject].lessons && Array.isArray(adminData[subject].lessons)) {
                            for (const lesson of adminData[subject].lessons) {
                                // Skip if visibility filter is applied and doesn't match
                                if (lessonsVisibilityFilter === 'published' && !lesson.isPublished) continue;
                                if (lessonsVisibilityFilter === 'private' && lesson.isPublished) continue;
                                
                                hasLessons = true;
                                
                                const isPublished = lesson.isPublished ? '🔓 Published' : '🔒 Private';
                                const hasPDF = lesson.pdfUrl ? '✅ Yes' : '❌ No';
                                
                                const row = document.createElement('tr');
                                row.style.borderBottom = '1px solid var(--border)';
                                row.innerHTML = `
                                    <td style="padding: 1rem; max-width: 300px; overflow: hidden; text-overflow: ellipsis;"><strong>${lesson.title || 'Untitled'}</strong></td>
                                    <td style="padding: 1rem;">${subject}</td>
                                    <td style="padding: 1rem; text-align: center;">${isPublished}</td>
                                    <td style="padding: 1rem; text-align: center;">${hasPDF}</td>
                                    <td style="padding: 1rem; text-align: center;">
                                        <button class="admin-btn-lesson-publish" data-lesson-id="${lesson.id}" data-subject="${subject}" style="padding: 0.5rem 1rem; background: ${lesson.isPublished ? '#666' : '#28a745'}; color: white; border: none; border-radius: var(--radius); cursor: pointer; font-size: 0.85rem; margin-right: 0.5rem;">${lesson.isPublished ? 'Unpublish' : 'Publish'}</button>
                                        <button class="admin-btn-lesson-delete" data-lesson-id="${lesson.id}" data-subject="${subject}" style="padding: 0.5rem 1rem; background: var(--error); color: white; border: none; border-radius: var(--radius); cursor: pointer; font-size: 0.85rem;">Delete</button>
                                    </td>
                                `;
                                lessonsTableBody.appendChild(row);
                            }
                        }
                    }
                    
                    if (!hasLessons) {
                        lessonsTableBody.innerHTML = '<tr style="border-bottom: 1px solid var(--border);"><td colspan="5" style="padding: 2rem; text-align: center; color: var(--text-muted);">No lessons match your filters.</td></tr>';
                    }
                    
                    // Attach event listeners for publish buttons
                    document.querySelectorAll('.admin-btn-lesson-publish').forEach(btn => {
                        btn.addEventListener('click', () => {
                            const lessonId = btn.dataset.lessonId;
                            const subject = btn.dataset.subject;
                            adminToggleLessonPublish(lessonId, subject);
                        });
                    });
                    
                    // Attach event listeners for delete buttons
                    document.querySelectorAll('.admin-btn-lesson-delete').forEach(btn => {
                        btn.addEventListener('click', () => {
                            const lessonId = btn.dataset.lessonId;
                            const subject = btn.dataset.subject;
                            adminDeleteLesson(lessonId, subject);
                        });
                    });
                }
            }).catch(error => {
                console.error('Error loading admin lessons:', error);
                lessonsTableBody.innerHTML = '<tr style="border-bottom: 1px solid var(--border);"><td colspan="5" style="padding: 2rem; text-align: center; color: var(--error);">Error loading lessons</td></tr>';
            });
        }
    }
}

// Manage all questions in a course at once
function showCourseManageModal(courseId, subject) {
    refreshEceDB();
    
    const course = eceDB[subject]?.courses?.find(c => c.id === courseId);
    if (!course) {
        showNotification('Course not found', 'error');
        return;
    }
    
    // Count questions by visibility
    let publicCount = 0, privateCount = 0;
    
    for (const question of course.questions || []) {
        const visibility = question.visibility || 'public';
        if (visibility === 'public') {
            publicCount++;
        } else {
            privateCount++;
        }
    }
    
    // Update modal content
    document.getElementById('course-manage-title').textContent = `Manage: ${course.title}`;
    document.getElementById('course-manage-total').textContent = course.questions?.length || 0;
    document.getElementById('course-manage-public').textContent = publicCount;
    document.getElementById('course-manage-private').textContent = privateCount;
    
    // Show modal
    const modal = document.getElementById('admin-manage-course-modal');
    modal.classList.remove('hidden');
    
    // Reset button styles
    const publicBtn = document.getElementById('course-manage-public-btn');
    const privateBtn = document.getElementById('course-manage-private-btn');
    
    // Highlight the button that matches current state
    if (publicCount > privateCount) {
        // More public questions - highlight public button
        publicBtn.classList.remove('btn-secondary');
        publicBtn.classList.add('btn-primary');
        privateBtn.classList.remove('btn-primary');
        privateBtn.classList.add('btn-secondary');
    } else {
        // More private questions - highlight private button
        privateBtn.classList.remove('btn-secondary');
        privateBtn.classList.add('btn-primary');
        publicBtn.classList.remove('btn-primary');
        publicBtn.classList.add('btn-secondary');
    }
    
    // Public button
    document.getElementById('course-manage-public-btn').onclick = async () => {
        for (const question of course.questions || []) {
            question.visibility = 'public';
            question.assignedTo = [];
        }
        saveExamData(eceDB);
        if (currentUser) {
            await saveUserDataToFirestore(currentUser.id, eceDB);
        }
        showNotification(`All questions in "${course.title}" set to public`, 'success');
        modal.classList.add('hidden');
        renderAdminDashboard();
    };
    
    // Private button
    document.getElementById('course-manage-private-btn').onclick = async () => {
        for (const question of course.questions || []) {
            question.visibility = 'private';
        }
        saveExamData(eceDB);
        if (currentUser) {
            await saveUserDataToFirestore(currentUser.id, eceDB);
        }
        showNotification(`All questions in "${course.title}" set to private`, 'success');
        modal.classList.add('hidden');
        renderAdminDashboard();
    };
    
    // Cancel button
    document.getElementById('course-manage-cancel-btn').onclick = () => {
        modal.classList.add('hidden');
    };
}

function showAdminVisibilityModal(questionId) {
    // Refresh data first
    refreshEceDB();
    
    // Find the question
    let question = null;
    let subjectName = '';
    
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            for (const q of course.questions || []) {
                if (q.id === questionId) {
                    question = q;
                    subjectName = subject;
                    break;
                }
            }
            if (question) break;
        }
        if (question) break;
    }
    
    if (!question) {
        showNotification('Question not found', 'error');
        return;
    }
    
    // Show the modal
    const modal = document.getElementById('admin-edit-visibility-modal');
    const preview = document.getElementById('admin-visibility-question-preview');
    preview.textContent = `"${question.question.substring(0, 80)}..."`;
    
    // Set current visibility
    const visibility = question.visibility || 'public';
    document.querySelector(`input[name="visibility"][value="${visibility}"]`).checked = true;
    
    modal.classList.remove('hidden');
    
    // Save handler
    const saveFn = () => {
        const newVisibility = document.querySelector('input[name="visibility"]:checked').value;
        updateQuestionVisibility(questionId, newVisibility);
        modal.classList.add('hidden');
    };
    
    // Cancel handler
    const cancelFn = () => {
        modal.classList.add('hidden');
    };
    
    document.getElementById('admin-visibility-save-btn').onclick = saveFn;
    document.getElementById('admin-visibility-cancel-btn').onclick = cancelFn;
}

// Open Edit Question Modal
function showEditQuestionModal() {
    // Refresh data first
    refreshEceDB();
    
    const modal = document.getElementById('admin-edit-question-modal');
    modal.classList.remove('hidden');
    
    // Populate all questions in the search list
    const questionList = document.getElementById('admin-question-list');
    questionList.innerHTML = '';
    
    const allQuestions = [];
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            for (const q of course.questions || []) {
                allQuestions.push({ ...q, subject, course: course.name });
            }
        }
    }
    
    // Search functionality
    const searchInput = document.getElementById('admin-question-search');
    const detailsDiv = document.getElementById('admin-question-details');
    let selectedQuestion = null;
    
    const updateList = () => {
        questionList.innerHTML = '';
        const searchTerm = searchInput.value.toLowerCase();
        
        allQuestions.forEach(q => {
            if (q.question.toLowerCase().includes(searchTerm)) {
                const li = document.createElement('li');
                li.style.cssText = 'padding:0.75rem; border-bottom: 1px solid var(--border); cursor:pointer; transition: background 0.2s;';
                li.textContent = q.question.substring(0, 60) + '...';
                li.onmouseover = () => li.style.background = 'var(--border-hover)';
                li.onmouseout = () => li.style.background = 'transparent';
                li.onclick = () => selectQuestion(q);
                questionList.appendChild(li);
            }
        });
    };
    
    const selectQuestion = (q) => {
        selectedQuestion = q;
        document.getElementById('admin-edit-question-text').value = q.question;
        document.getElementById('admin-edit-optionA').value = q.optionA || '';
        document.getElementById('admin-edit-optionB').value = q.optionB || '';
        document.getElementById('admin-edit-optionC').value = q.optionC || '';
        document.getElementById('admin-edit-optionD').value = q.optionD || '';
        document.getElementById('admin-edit-correct').value = q.correct || 'A';
        detailsDiv.style.display = 'block';
        questionList.innerHTML = '';
    };
    
    searchInput.oninput = updateList;
    updateList();
    
    // Save handler
    document.getElementById('admin-edit-question-save-btn').onclick = () => {
        if (!selectedQuestion) {
            showNotification('Please select a question first', 'error');
            return;
        }
        
        selectedQuestion.question = document.getElementById('admin-edit-question-text').value;
        selectedQuestion.optionA = document.getElementById('admin-edit-optionA').value;
        selectedQuestion.optionB = document.getElementById('admin-edit-optionB').value;
        selectedQuestion.optionC = document.getElementById('admin-edit-optionC').value;
        selectedQuestion.optionD = document.getElementById('admin-edit-optionD').value;
        selectedQuestion.correct = document.getElementById('admin-edit-correct').value;
        
        saveExamData(eceDB);
        saveUserDataToFirestore(currentUser.id, eceDB);
        showNotification('Question updated successfully', 'success');
        modal.classList.add('hidden');
        renderAdminDashboard();
    };
    
    document.getElementById('admin-edit-question-cancel-btn').onclick = () => {
        modal.classList.add('hidden');
    };
}

// Open Manage Access Modal
function showManageAccessModal() {
    // Refresh data first
    refreshEceDB();
    
    const modal = document.getElementById('admin-manage-access-modal');
    modal.classList.remove('hidden');
    
    const selectedCourses = new Set(); // Will store course IDs
    
    // Populate courses
    const questionsList = document.getElementById('admin-access-questions-list');
    const allCourses = [];
    
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            allCourses.push({ ...course, subject });
        }
    }
    
    const subjectFilter = document.getElementById('admin-subject-filter');
    const updateCourses = () => {
        questionsList.innerHTML = '';
        const filter = subjectFilter.value;
        
        allCourses.forEach(course => {
            if (!filter || course.subject === filter) {
                const label = document.createElement('label');
                label.style.cssText = 'display:flex; align-items:center; gap:0.5rem; cursor:pointer; padding:0.5rem;';
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                checkbox.style.cursor = 'pointer';
                checkbox.onchange = () => {
                    if (checkbox.checked) {
                        selectedCourses.add(course.id);
                    } else {
                        selectedCourses.delete(course.id);
                    }
                    // Calculate total questions in selected courses
                    let totalQuestions = 0;
                    selectedCourses.forEach(courseId => {
                        const foundCourse = allCourses.find(c => c.id === courseId);
                        if (foundCourse) totalQuestions += (foundCourse.questions || []).length;
                    });
                    document.getElementById('admin-access-selected-count').textContent = selectedCourses.size + ' course(s), ' + totalQuestions + ' question(s)';
                };
                label.appendChild(checkbox);
                label.appendChild(document.createTextNode(`${course.title} (${(course.questions || []).length} questions)`));
                questionsList.appendChild(label);
            }
        });
    };
    
    subjectFilter.onchange = updateCourses;
    updateCourses();
    
    // Populate users - textarea for email input
    const usersList = document.getElementById('admin-access-users-list');
    usersList.innerHTML = '<textarea id="admin-user-emails" placeholder="Enter email addresses (one per line)" style="width:100%; padding:0.75rem; border:1px solid var(--border); border-radius:var(--radius); background:var(--bg-color); color:var(--text-main); min-height:150px; font-family:monospace; resize: vertical;"></textarea>';
    
    // Track selected users for display
    const userEmailsInput = document.getElementById('admin-user-emails');
    userEmailsInput.addEventListener('input', () => {
        const emails = userEmailsInput.value.split('\n').map(e => e.trim()).filter(e => e);
        document.getElementById('admin-access-selected-users').textContent = emails.length;
    });
    
    // Save handler - remove old listeners first to avoid duplicates
    const saveBtn = document.getElementById('admin-manage-access-save-btn');
    const cancelBtn = document.getElementById('admin-manage-access-cancel-btn');
    
    // Clone and replace to remove old event listeners
    const newSaveBtn = saveBtn.cloneNode(true);
    const newCancelBtn = cancelBtn.cloneNode(true);
    saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
    cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
    
    newSaveBtn.onclick = async () => {
        if (selectedCourses.size === 0) {
            showNotification('Please select at least one course', 'error');
            return;
        }
        
        const emailsText = document.getElementById('admin-user-emails').value;
        const userEmails = emailsText.split('\n').map(e => e.trim().toLowerCase()).filter(e => e);
        
        if (userEmails.length === 0) {
            showNotification('Please enter at least one user email', 'error');
            return;
        }
        
        // Assign all questions in selected courses to the users
        let questionsAssigned = 0;
        let coursesFound = 0;
        
        selectedCourses.forEach(courseId => {
            for (const subject in eceDB) {
                const course = eceDB[subject].courses.find(c => c.id === courseId);
                if (course) {
                    coursesFound++;
                    for (const q of course.questions || []) {
                        q.visibility = 'private';
                        q.assignedTo = userEmails;
                        questionsAssigned++;
                    }
                }
            }
        });
        
        if (questionsAssigned === 0) {
            showNotification('No questions found in selected courses', 'error');
            return;
        }
        
        try {
            saveExamData(eceDB);
            
            if (currentUser) {
                await saveUserDataToFirestore(currentUser.id, eceDB);
            }
            
            showNotification(`✅ ${questionsAssigned} question(s) in ${coursesFound} course(s) assigned to ${userEmails.length} user(s)`, 'success');
            modal.classList.add('hidden');
            selectedCourses.clear();
            renderAdminDashboard();
        } catch (error) {
            showNotification('Error during assignment: ' + error.message, 'error');
        }
    };
    
    newCancelBtn.onclick = () => {
        modal.classList.add('hidden');
    };
}

function deleteQuestion(questionId) {
    console.log(`🗑️ Deleting question ${questionId}...`);
    
    for (const subject in eceDB) {
        for (const course of eceDB[subject].courses || []) {
            const index = (course.questions || []).findIndex(q => q.id === questionId);
            if (index > -1) {
                course.questions.splice(index, 1);
                saveExamData(eceDB);
                saveUserDataToFirestore(currentUser.id, eceDB);
                showNotification('Question deleted successfully', 'success');
                renderAdminDashboard();
                return;
            }
        }
    }
}

// Initialize visuals
document.addEventListener('DOMContentLoaded', async () => {
    // Load user first, BEFORE rendering anything
    loadCurrentUser();
    
    // If user is logged in, load their exam data from Firebase
    if (currentUser && db) {
        console.log('🔄 Page reload detected - loading exam data from Firebase for user:', currentUser.id);
        try {
            const firebaseExamData = await loadExamDataFromFirebase(currentUser.id);
            if (firebaseExamData) {
                const userDataKey = `eceUser_${currentUser.id}`;
                localStorage.setItem(userDataKey, JSON.stringify(firebaseExamData));
                console.log('✅ Exam data loaded from Firebase on page reload, refreshing eceDB...');
                // Reload eceDB from localStorage with the correct user-specific key
                eceDB = JSON.parse(localStorage.getItem(userDataKey));
                
                // Ensure all questions have IDs (for backward compatibility)
                for (const subject in eceDB) {
                    for (const course of eceDB[subject].courses || []) {
                        for (const question of course.questions || []) {
                            if (!question.id) {
                                question.id = "q_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9);
                            }
                        }
                    }
                }
            }
            
            // Load exam history (test results) from Firebase
            const firebaseHistory = await loadExamHistoryFromFirebase(currentUser.id);
            if (firebaseHistory) {
                const historyKey = `eceHistory_${currentUser.id}`;
                localStorage.setItem(historyKey, JSON.stringify(firebaseHistory));
                console.log('✅ Exam history loaded from Firebase on page reload, charts will update...');
            }
            
            // Load admin's public courses and merge them into eceDB
            if (db) {
                try {
                    const adminsSnapshot = await db.collection('users').where('isAdmin', '==', true).get();
                    console.log('🔍 Found admins with isAdmin=true:', adminsSnapshot.docs.length);
                    
                    for (const adminDoc of adminsSnapshot.docs) {
                        const adminId = adminDoc.id;
                        const adminExamDataSnap = await db.collection('examData').doc(adminId).get();
                        
                        if (adminExamDataSnap.exists) {
                            const adminData = adminExamDataSnap.data();
                            const currentUserEmail = (currentUser.email || '').toLowerCase();
                            
                            // Merge admin's public AND assigned private courses/questions into user's eceDB
                            for (const subject in adminData) {
                                if (!eceDB[subject]) {
                                    eceDB[subject] = { courses: [] };
                                }
                                
                                for (const adminCourse of adminData[subject].courses || []) {
                                    // Filter for questions that are:
                                    // 1. Public (everyone sees them)
                                    // 2. Private but assigned to this user (only assigned users see them)
                                    const accessibleQuestions = (adminCourse.questions || []).filter(q => {
                                        const isPublic = q.visibility === 'public' || !q.visibility;
                                        const isAssignedToUser = q.assignedTo && Array.isArray(q.assignedTo) && 
                                                               q.assignedTo.some(email => email.toLowerCase() === currentUserEmail);
                                        return isPublic || isAssignedToUser;
                                    });
                                    
                                    if (accessibleQuestions.length > 0) {
                                        // Check if course already exists in user's data
                                        const existingCourse = eceDB[subject].courses.find(c => c.id === adminCourse.id);
                                        if (!existingCourse) {
                                            // Add admin's course with accessible questions
                                            eceDB[subject].courses.push({
                                                ...adminCourse,
                                                questions: accessibleQuestions,
                                                isAdmin: true
                                            });
                                        }
                                    }
                                }
                            }
                        }
                    }
                    console.log('✅ Admin public courses merged into eceDB');
                } catch (error) {
                    console.warn('Could not load admin public courses:', error);
                }
            }
        } catch (error) {
            console.error('Error loading exam data on page reload:', error);
        }
    }
    
    updateHeroButtons();
    
    // Initialize admin panel if user is admin
    if (isAdmin) {
        console.log('🔐 Initializing admin panel...');
        renderAdminDashboard();
        
        // Attach admin button event listeners
        document.getElementById('admin-btn-add-question').addEventListener('click', () => {
            document.querySelector('.nav-item-link[data-target="subjects"]').click();
            showNotification('Navigate to Modules to add a question', 'info');
        });
        
        document.getElementById('admin-btn-edit-question').addEventListener('click', () => {
            showEditQuestionModal();
        });
        
        document.getElementById('admin-btn-manage-access').addEventListener('click', () => {
            showManageAccessModal();
        });
        
        // Attach filter listeners
        document.getElementById('admin-filter-subject').addEventListener('change', () => {
            renderAdminDashboard(); // Re-render with filtered data
        });
        
        document.getElementById('admin-filter-visibility').addEventListener('change', () => {
            renderAdminDashboard(); // Re-render with filtered data
        });
        
        // Attach lessons filter listeners
        document.getElementById('admin-lessons-filter-subject').addEventListener('change', () => {
            renderAdminDashboard(); // Re-render with filtered data
        });
        
        document.getElementById('admin-lessons-filter-visibility').addEventListener('change', () => {
            renderAdminDashboard(); // Re-render with filtered data
        });
    }
    
    if (currentUser) {
        renderAnalytics();
        renderPerformanceTrends();
        initializeTrendFilters();
        // Note: renderProfilePage() is called only when user navigates to profile section
    } else {
        // Redirect to home if not logged in
        document.getElementById('auth-status').style.display = 'flex';
    }

    // Setup modal search functionality
    setupSearchModal();
    
    // Setup exam quit button
    setupExamQuitButton();
});

// --- Exam Mode UI Management ---
function enterExamMode() {
    // Hide the dock navigation
    const dock = document.querySelector('.glass-dock');
    if (dock) dock.style.display = 'none';
    
    // Show the quit button
    const quitBtn = document.getElementById('exam-mode-quit-btn');
    if (quitBtn) quitBtn.style.display = 'block';
}

function exitExamMode() {
    // Show the dock navigation
    const dock = document.querySelector('.glass-dock');
    if (dock) dock.style.display = 'flex';
    
    // Hide the quit button
    const quitBtn = document.getElementById('exam-mode-quit-btn');
    if (quitBtn) quitBtn.style.display = 'none';
}

// Setup exam mode - Quit button functionality
function setupExamQuitButton() {
    const quitBtn = document.getElementById('quit-exam-btn');
    if (!quitBtn) return;
    
    quitBtn.addEventListener('click', () => {
        // Show custom quit confirmation modal
        const quitModal = document.getElementById('quit-exam-modal');
        if (quitModal) {
            quitModal.classList.remove('hidden');
        }
    });
    
    // Handle quit confirmation
    const quitConfirmBtn = document.getElementById('quit-confirm-btn');
    if (quitConfirmBtn) {
        quitConfirmBtn.addEventListener('click', () => {
            // Clear exam state
            clearInterval(timerInterval);
            examMode = 'practice';
            currentQuestionIndex = 0;
            currentSection = 0;
            examQuestionsPool = [];
            userAnswers = [];
            selectedCourseDataForExam = null;
            sectionQuestionsPool = {};
            sectionAnswers = {};
            currentLessonQuiz = null;
            
            // Exit exam mode
            exitExamMode();
            
            // Hide exam container
            const examContainer = document.getElementById('quiz-container');
            const startScreen = document.getElementById('quiz-start-screen');
            if (examContainer) examContainer.classList.add('hidden');
            if (startScreen) startScreen.classList.remove('hidden');
            
            // Hide the modal
            const quitModal = document.getElementById('quit-exam-modal');
            if (quitModal) quitModal.classList.add('hidden');
            
            // Navigate back to quiz home
            const quizNav = document.querySelector('[data-target="quiz"]');
            if (quizNav) quizNav.click();
        });
    }
    
    // Handle cancel
    const quitCancelBtn = document.getElementById('quit-cancel-btn');
    if (quitCancelBtn) {
        quitCancelBtn.addEventListener('click', () => {
            const quitModal = document.getElementById('quit-exam-modal');
            if (quitModal) quitModal.classList.add('hidden');
        });
    }
}

// --- Results Search Functionality ---
// Setup modal search functionality
function setupSearchModal() {
    const searchNavBtn = document.getElementById('search-nav-btn');
    const searchModal = document.getElementById('search-modal');
    const searchInput = document.getElementById('search-modal-input');
    const closeSearchBtn = document.getElementById('search-modal-close-btn');
    const searchHeader = document.getElementById('search-header');
    const resultsContainer = document.getElementById('search-results-container');
    
    if (!searchNavBtn || !searchModal) return;
    
    // Open modal when clicking search button
    searchNavBtn.addEventListener('click', (e) => {
        e.preventDefault();
        searchModal.classList.remove('hidden');
        searchInput.focus();
        // Reset to initial state
        searchHeader.style.padding = '2rem';
        searchHeader.style.minHeight = '100px';
        resultsContainer.innerHTML = `
            <div style="text-align: center; color: var(--text-muted); padding: 3rem 1rem;">
                <p style="font-size: 1.1rem; margin: 0;">🔍 Type something to search</p>
                <p style="font-size: 0.9rem; margin: 0.5rem 0 0 0;">Search Wikipedia for concepts and articles</p>
            </div>
        `;
        searchInput.value = '';
    });
    
    // Close modal
    closeSearchBtn.addEventListener('click', () => {
        searchModal.classList.add('hidden');
    });
    
    // Close when clicking outside modal
    searchModal.addEventListener('click', (e) => {
        if (e.target === searchModal) {
            searchModal.classList.add('hidden');
        }
    });
    
    // Search on Enter key
    searchInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            const query = searchInput.value.trim();
            if (query) {
                performModalSearch(query);
            }
        }
    });
}

function performModalSearch(query) {
    const searchHeader = document.getElementById('search-header');
    const resultsContainer = document.getElementById('search-results-container');
    
    // Show loading
    resultsContainer.innerHTML = `
        <div style="text-align: center; padding: 2rem;">
            <div style="animation: spin 1s linear infinite; font-size: 2rem; margin-bottom: 1rem;">⏳</div>
            <p style="color: var(--text-muted);">Searching for <strong style="color: var(--text-main);">"${query}"</strong>...</p>
        </div>
    `;
    
    // Animate header to shrink
    searchHeader.style.outline = 'all 0.3s ease';
    searchHeader.style.padding = '1rem 2rem';
    searchHeader.style.minHeight = 'auto';
    
    // Fetch from Wikipedia API
    fetch(`https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*`)
        .then(response => response.json())
        .then(data => {
            displayModalWikipediaResults(query, data);
        })
        .catch(error => {
            console.error('Search error:', error);
            resultsContainer.innerHTML = `
                <div style="padding: 1.5rem; text-align: center;">
                    <p style="color: var(--error); margin: 0;">❌ Search error</p>
                    <p style="color: var(--text-muted); font-size: 0.9rem; margin: 0.5rem 0;">Try searching for a different term</p>
                </div>
            `;
        });
}

function displayGoogleSearchResults(query) {
    // Legacy function kept for compatibility, calls modal version
    performModalSearch(query);
}

function displayModalWikipediaResults(query, data) {
    const resultsContainer = document.getElementById('search-results-container');
    
    resultsContainer.innerHTML = '';
    const container = document.createElement('div');
    
    // Add Google search button
    const googleBtn = document.createElement('a');
    googleBtn.href = `https://www.google.com/search?q=${encodeURIComponent(query)}`;
    googleBtn.target = '_blank';
    googleBtn.style.display = 'flex';
    googleBtn.style.alignItems = 'center';
    googleBtn.style.justifyContent = 'center';
    googleBtn.style.gap = '0.75rem';
    googleBtn.style.padding = '0.75rem 1rem';
    googleBtn.style.background = 'linear-gradient(135deg, var(--primary) 0%, var(--accent) 100%)';
    googleBtn.style.color = 'white';
    googleBtn.style.textDecoration = 'none';
    googleBtn.style.borderRadius = 'var(--radius)';
    googleBtn.style.fontWeight = '600';
    googleBtn.style.marginBottom = '1.5rem';
    googleBtn.style.cursor = 'pointer';
    googleBtn.style.transition = 'transform 0.2s';
    googleBtn.style.fontSize = '0.95rem';
    googleBtn.onmouseover = () => googleBtn.style.transform = 'scale(1.02)';
    googleBtn.onmouseout = () => googleBtn.style.transform = 'scale(1)';
    googleBtn.innerHTML = `
        <span>🔍</span>
        <span>Search on Google</span>
        <span style="font-size: 1.1rem;">⬈</span>
    `;
    container.appendChild(googleBtn);
    
    // Add results title with search query
    const resultsTitle = document.createElement('div');
    resultsTitle.style.marginBottom = '1.5rem';
    resultsTitle.style.paddingBottom = '1rem';
    resultsTitle.style.borderBottom = '1px solid var(--border)';
    resultsTitle.innerHTML = `
        <h4 style="margin: 0 0 0.5rem 0; color: var(--text-main);">Wikipedia Results</h4>
        <p style="margin: 0; color: var(--text-muted); font-size: 0.9rem;">for <strong style="color: var(--primary);">"${query}"</strong></p>
    `;
    container.appendChild(resultsTitle);
    
    if (data.query && data.query.search && data.query.search.length > 0) {
        const resultsList = document.createElement('div');
        resultsList.style.display = 'grid';
        resultsList.style.gap = '0.75rem';
        
        data.query.search.slice(0, 8).forEach(result => {
            const resultCard = document.createElement('div');
            resultCard.style.padding = '1rem';
            resultCard.style.background = 'var(--bg-color)';
            resultCard.style.border = '1px solid var(--border)';
            resultCard.style.borderRadius = 'var(--radius)';
            resultCard.style.cursor = 'pointer';
            resultCard.style.transition = 'all 0.2s';
            
            resultCard.onmouseover = () => {
                resultCard.style.background = 'var(--bg-alt)';
                resultCard.style.borderColor = 'var(--primary)';
                resultCard.style.transform = 'translateX(4px)';
            };
            resultCard.onmouseout = () => {
                resultCard.style.background = 'var(--bg-color)';
                resultCard.style.borderColor = 'var(--border)';
                resultCard.style.transform = 'translateX(0)';
            };
            
            // Clean snippet text
            let snippet = result.snippet.replace(/<[^>]*>/g, '');
            if (snippet.length > 120) {
                snippet = snippet.substring(0, 120) + '...';
            }
            
            resultCard.innerHTML = `
                <div style="color: var(--primary); font-weight: 600; margin-bottom: 0.5rem; font-size: 0.95rem;">
                    📖 ${result.title}
                </div>
                <div style="color: var(--text-muted); font-size: 0.85rem; line-height: 1.4;">
                    ${snippet}
                </div>
            `;
            
            resultCard.onclick = () => displayModalWikipediaArticle(result.title);
            resultsList.appendChild(resultCard);
        });
        
        container.appendChild(resultsList);
    } else {
        const emptyState = document.createElement('div');
        emptyState.style.padding = '1.5rem';
        emptyState.style.background = 'var(--bg-alt)';
        emptyState.style.borderRadius = 'var(--radius)';
        emptyState.style.textAlign = 'center';
        emptyState.innerHTML = `
            <p style="color: var(--text-muted); margin: 0; font-size: 0.9rem;">
                No results found. Try a different search term.
            </p>
        `;
        container.appendChild(emptyState);
    }
    
    resultsContainer.appendChild(container);
}

function displayModalWikipediaArticle(title) {
    const resultsContainer = document.getElementById('search-results-container');
    
    // Show loading
    resultsContainer.innerHTML = `
        <div style="text-align: center; padding: 2rem;">
            <div style="animation: spin 1s linear infinite; font-size: 2rem; margin-bottom: 1rem;">⏳</div>
            <p style="color: var(--text-muted);">Loading <strong style="color: var(--text-main);">"${title}"</strong>...</p>
        </div>
    `;
    
    // Fetch article content from Wikipedia API
    fetch(`https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=extracts&explaintext=true&format=json&origin=*`)
        .then(response => response.json())
        .then(data => {
            const pages = data.query.pages;
            const page = Object.values(pages)[0];
            
            if (page.extract) {
                displayModalArticleContent(title, page.extract);
            } else {
                resultsContainer.innerHTML = `
                    <div style="padding: 1.5rem;">
                        <button onclick="performModalSearch('${title}')" style="padding: 0.75rem 1rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; margin-bottom: 1rem;">
                            ← Back to Results
                        </button>
                        <p style="color: var(--error);">Could not load article content</p>
                    </div>
                `;
            }
        })
        .catch(error => {
            console.error('Article fetch error:', error);
            resultsContainer.innerHTML = `
                <div style="padding: 1.5rem;">
                    <button onclick="location.reload()" style="padding: 0.75rem 1rem; background: var(--primary); color: white; border: none; border-radius: var(--radius); cursor: pointer; margin-bottom: 1rem;">
                        ← Back to Search
                    </button>
                    <p style="color: var(--error);">Error loading article</p>
                </div>
            `;
        });
}

function displayModalArticleContent(title, extract) {
    const resultsContainer = document.getElementById('search-results-container');
    resultsContainer.innerHTML = '';
    
    const container = document.createElement('div');
    
    // Back button
    const backBtn = document.createElement('button');
    backBtn.innerHTML = '← Back to Results';
    backBtn.style.padding = '0.75rem 1rem';
    backBtn.style.background = 'var(--primary)';
    backBtn.style.color = 'white';
    backBtn.style.border = 'none';
    backBtn.style.borderRadius = 'var(--radius)';
    backBtn.style.cursor = 'pointer';
    backBtn.style.marginBottom = '1.5rem';
    backBtn.style.fontWeight = '600';
    backBtn.style.transition = 'opacity 0.2s';
    backBtn.onmouseover = () => backBtn.style.opacity = '0.9';
    backBtn.onmouseout = () => backBtn.style.opacity = '1';
    backBtn.onclick = () => {
        // Get the search input value or use a default
        const searchInput = document.getElementById('search-modal-input');
        const query = searchInput ? searchInput.value : title;
        performModalSearch(query);
    };
    container.appendChild(backBtn);
    
    // Article title
    const titleElement = document.createElement('h2');
    titleElement.textContent = title;
    titleElement.style.margin = '0 0 1rem 0';
    titleElement.style.color = 'var(--text-main)';
    titleElement.style.fontSize = '1.3rem';
    titleElement.style.paddingBottom = '0.75rem';
    titleElement.style.borderBottom = '2px solid var(--border)';
    container.appendChild(titleElement);
    
    // Article content
    const contentDiv = document.createElement('div');
    contentDiv.style.color = 'var(--text-main)';
    contentDiv.style.fontSize = '0.95rem';
    contentDiv.style.lineHeight = '1.6';
    
    // Split content into paragraphs and add styling
    const paragraphs = extract.split('\n').filter(p => p.trim());
    paragraphs.slice(0, 15).forEach((para, idx) => {
        if (para.trim()) {
            const p = document.createElement('p');
            p.textContent = para;
            p.style.marginBottom = '1rem';
            if (idx === 0) {
                p.style.fontWeight = '600';
                p.style.color = 'var(--primary)';
                p.style.marginBottom = '1.5rem';
            }
            contentDiv.appendChild(p);
        }
    });
    
    // Add "read more on Wikipedia" link
    const moreLink = document.createElement('div');
    moreLink.style.marginTop = '2rem';
    moreLink.style.paddingTop = '1rem';
    moreLink.style.borderTop = '1px solid var(--border)';
    moreLink.innerHTML = `
        <a href="https://en.wikipedia.org/wiki/${encodeURIComponent(title)}" target="_blank" style="display: inline-flex; align-items: center; gap: 0.5rem; color: var(--primary); text-decoration: none; font-size: 0.9rem; cursor: pointer;">
            📖 Read full article on Wikipedia
            <span>→</span>
        </a>
    `;
    contentDiv.appendChild(moreLink);
    
    container.appendChild(contentDiv);
    resultsContainer.appendChild(container);
}