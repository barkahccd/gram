const fs = require('fs');
const readline = require('readline');

const BASE_URL = "https://app.gramnetwork.online";
let RUN_MODE = "1";

// Warna disederhanakan agar lebih nyaman di mata (standar terminal)
const colors = {
    reset: "\x1b[0m",
    green: "\x1b[32m", 
    cyan: "\x1b[36m",  
    magenta: "\x1b[35m",
    yellow: "\x1b[33m",
    red: "\x1b[31m",
    gray: "\x1b[90m",
    white: "\x1b[37m"
};

let ACCOUNTS = [];
const GLOBAL_STATE = {}; 

try {
    const raw = fs.readFileSync('./data.txt', 'utf8');
    const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);

    if (lines.length === 0) throw new Error("File data.txt kosong!");

    for (const [i, initData] of lines.entries()) {
        try {
            const urlParams = new URLSearchParams(initData);
            const userObj = JSON.parse(decodeURIComponent(urlParams.get('user')));
            const username = userObj.username || `Akun_${i + 1}`;
            
            ACCOUNTS.push({ initData, tgId: userObj.id, username: username });
            
            GLOBAL_STATE[username] = { 
                status: "Memulai...", 
                balance: 0, 
                energy: 0,
                tasksCleared: 0 
            }; 
        } catch {
            console.warn(`${colors.yellow}⚠️  Baris ${i + 1} gagal di-parse, dilewati.${colors.reset}`);
        }
    }

    if (ACCOUNTS.length === 0) throw new Error("Tidak ada akun valid di data.txt!");
    
} catch (err) {
    console.error(`${colors.red}❌ Gagal memuat data.txt: ${err.message}${colors.reset}`);
    process.exit(1);
}

function printDashboard() {
    const allUsers = Object.keys(GLOBAL_STATE);
    const retrying = allUsers.filter(u => GLOBAL_STATE[u].status === "Retry");
    const active = allUsers.filter(u => GLOBAL_STATE[u].status === "Mining" || GLOBAL_STATE[u].status === "Clearing Tasks");

    let totalBalance = 0;
    let totalEnergy = 0;
    let totalTasks = 0;
    
    allUsers.forEach(u => {
        totalBalance += GLOBAL_STATE[u].balance;
        totalEnergy += GLOBAL_STATE[u].energy;
        totalTasks += GLOBAL_STATE[u].tasksCleared;
    });

    console.log(`\n${colors.cyan}╭────────────────────────────────────────────────────────────╮${colors.reset}`);
    console.log(`${colors.cyan}│${colors.white}                    📊 STATUS DASHBOARD                     ${colors.cyan}│${colors.reset}`);
    console.log(`${colors.cyan}├────────────────────────────────────────────────────────────┤${colors.reset}`);
    console.log(`${colors.cyan}│${colors.reset} 🟢 Akun Aktif          : ${colors.green}${active.length} / ${allUsers.length}${colors.reset}`);
    console.log(`${colors.cyan}│${colors.reset} 💰 Total Balance Semua : ${colors.green}${totalBalance.toFixed(2)}${colors.reset}`);
    if (RUN_MODE === "1") {
        console.log(`${colors.cyan}│${colors.reset} ⚡ Total Energy Semua  : ${colors.green}${totalEnergy}${colors.reset}`);
    }
    if (RUN_MODE === "2") {
        console.log(`${colors.cyan}│${colors.reset} 🎯 Total Task Selesai  : ${colors.cyan}${totalTasks} Tasks${colors.reset}`);
    }
    
    if (retrying.length > 0) {
        console.log(`${colors.cyan}│${colors.reset} 🟡 Akun Kena Retry     : ${colors.yellow}${retrying.length}${colors.reset}`);
        console.log(`${colors.cyan}│${colors.reset} 📋 List Retry          : ${colors.yellow}${retrying.join(', ')}${colors.reset}`);
    } else {
        console.log(`${colors.cyan}│${colors.reset} 🟡 Akun Kena Retry     : ${colors.green}0 (Aman)${colors.reset}`);
    }
    console.log(`${colors.cyan}├────────────────────────────────────────────────────────────┤${colors.reset}`);
    console.log(`${colors.cyan}│${colors.gray}          LapakShare | Follow Tele @LAPAKSHARE              ${colors.cyan}│${colors.reset}`);
    console.log(`${colors.cyan}╰────────────────────────────────────────────────────────────╯${colors.reset}\n`);
}

async function request(endpoint, method = "POST", account, extraBody = {}) {
    const { initData, tgId } = account;
    try {
        const url = method === "GET"
            ? `${BASE_URL}${endpoint}?initData=${encodeURIComponent(initData)}`
            : `${BASE_URL}${endpoint}`;

        const headers = {
            "User-Agent": "Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36",
            "Accept": "application/json, text/plain, */*",
            "Origin": "https://app.gramnetwork.online",
            "Referer": "https://app.gramnetwork.online/",
        };
        const options = { method, headers };

        if (method === "POST") {
            headers["Content-Type"] = "application/x-www-form-urlencoded";
            const body = new URLSearchParams({
                initData,
                ...(tgId && { telegram_id: String(tgId), user_id: String(tgId) }),
                ...extraBody 
            });
            options.body = body.toString();
        }

        const res = await fetch(url, options);
        const httpStatus = res.status;
        const text = await res.text();

        if (httpStatus >= 400) {
            return { success: false, _httpStatus: httpStatus, _raw: text.slice(0, 300) };
        }

        try { return JSON.parse(text); } 
        catch { return text; }
    } catch (err) {
        return { success: false, _error: err.message };
    }
}

async function completeTaskWithFallback(account, task) {
    const tag = `${colors.cyan}[${account.username}]${colors.reset}`;
    const numericId = String(task.id);
    const stringId  = task.task_id;

    const attempts = [
        { method: "POST", extra: { task_id: numericId } },
        { method: "POST", extra: { id: numericId } },
        { method: "POST", extra: { task_id: stringId } },
        { method: "POST", extra: { task_id: numericId, id: numericId } },
    ];

    for (const [idx, attempt] of attempts.entries()) {
        const res = await request("/api/complete_task.php", attempt.method, account, attempt.extra);
        const preview = typeof res === "object" ? JSON.stringify(res).slice(0, 80) : String(res).slice(0, 80);
        console.log(`${tag}   🔎 [Attempt ${idx + 1}] ${attempt.method} task_id=${task.task_id} → ${preview}`);

        if (res && res.success) return res; 
        await sleep(3000);
    }
    return null;
}

async function clearTasks(account) {
    const tag = `${colors.cyan}[${account.username}]${colors.reset}`;
    console.log(`${tag} 🔍 Memeriksa daftar Task...`);
    
    const taskData = await request("/api/get_tasks.php", "GET", account);

    if (!taskData || !taskData.success) {
        console.log(`${tag} ❌ Gagal mengambil daftar task.`);
        return;
    }

    if (!taskData.tasks || taskData.tasks.length === 0) {
        console.log(`${tag} ℹ️  Tidak ada task dari server.`);
        return;
    }

    const pendingTasks = taskData.tasks.filter(t => {
        const notDone = t.is_completed === false || t.is_completed === 0 || t.is_completed === "0";
        const isSocial = (t.category || "").toLowerCase() === "social";
        return notDone && isSocial;
    });
    
    if (pendingTasks.length === 0) {
        console.log(`${tag} ${colors.green}🎉 Tidak ada tugas Social yang tersisa!${colors.reset}`);
        return;
    }

    console.log(`${tag} 🎯 Ditemukan ${pendingTasks.length} task Social belum selesai.`);
    
    for (const task of pendingTasks) {
        console.log(`${tag}   ⏳ Mengerjakan [${task.title}] (id: ${task.task_id}) → jeda 35 detik...`);
        await sleep(35000); 

        const completeRes = await completeTaskWithFallback(account, task);

        if (completeRes && completeRes.success) {
            console.log(`${tag}   ✅ Sukses (+${completeRes.reward}) | Saldo Baru: ${completeRes.new_balance}`);
            GLOBAL_STATE[account.username].tasksCleared += 1;
            GLOBAL_STATE[account.username].balance = parseFloat(completeRes.new_balance || GLOBAL_STATE[account.username].balance);
        } else {
            console.log(`${tag}   ❌ Semua attempt gagal untuk task [${task.title}]. Skip.`);
        }
        await sleep(5000);
    }
}

async function processMiningMode(account) {
    const tag = `${colors.cyan}[${account.username}]${colors.reset}`;

    while (true) {
        const userData = await request("/api/get_user_data.php", "GET", account);

        if (!userData || !userData.success) {
            GLOBAL_STATE[account.username].status = "Retry";
            console.log(`${tag} ${colors.red}❌ Gagal ambil data. Retry dalam 15 detik...${colors.reset}`);
            await sleep(15 * 1000);
            continue; 
        }

        const user = userData.user;
        const timeLeftSeconds = parseInt(user.time_left_seconds) || 0;
        const status = user.mining_status ? user.mining_status.toLowerCase() : "inactive";

        GLOBAL_STATE[account.username].status = "Mining";
        GLOBAL_STATE[account.username].balance = parseFloat(user.total_balance || 0);
        GLOBAL_STATE[account.username].energy  = parseInt(user.energy || 0);

        console.log(`${tag} 💰 Bal: ${user.total_balance} | ⚡ En: ${user.energy} | ⛏️ Stat: ${user.mining_status} | 🎁 Daily: ${user.claim_in === "00:00:00" ? "READY!" : user.claim_in}`);

        const claimInZero = !user.claim_in || user.claim_in === "00:00:00";
        if (claimInZero) {
            console.log(`${tag} 🎁 Daily reward tersedia! Mencoba claim...`);
            const dailyRes = await request("/api/claim_daily.php", "POST", account);
            if (dailyRes?.success) {
                console.log(`${tag} ${colors.green}🎁 Daily claimed! +${dailyRes.reward || user.daily_reward} | Saldo: ${dailyRes.new_balance || "?"}${colors.reset}`);
                GLOBAL_STATE[account.username].balance = parseFloat(dailyRes.new_balance || GLOBAL_STATE[account.username].balance);
            } else {
                const dailyRes2 = await request("/api/daily_reward.php", "POST", account);
                if (dailyRes2?.success) {
                    console.log(`${tag} ${colors.green}🎁 Daily claimed! +${dailyRes2.reward || user.daily_reward} | Saldo: ${dailyRes2.new_balance || "?"}${colors.reset}`);
                }
            }
            await sleep(2000);
        }

        if (status === "active" && timeLeftSeconds > 0) {
            const waitMs = (timeLeftSeconds * 1000) + 3000; 
            console.log(`${tag} ⏳ Mining aktif. Tunggu ${formatDelay(waitMs)} lalu auto-claim...`);
            printDashboard();
            await sleep(waitMs);

            console.log(`${tag} ✅ Claim Mining...`);
            const claimRes = await request("/api/claim_mining.php", "POST", account);
            const claimedBal = claimRes?.new_balance || claimRes?.balance || "?";
            console.log(`${tag} 💎 Claimed! Saldo: ${claimedBal}`);
            await sleep(2000);
        } else {
            if (status === "active" && timeLeftSeconds <= 0) {
                console.log(`${tag} ✅ Waktu habis! Claim Mining...`);
                const claimRes = await request("/api/claim_mining.php", "POST", account);
                console.log(`${tag} 💎 Claimed! Saldo: ${claimRes?.new_balance || claimRes?.balance || "?"}`);
                await sleep(2000);
            }

            console.log(`${tag} 🚀 Start Mining sesi baru...`);
            const startRes = await request("/api/start_mining.php", "POST", account);
            if (!startRes || !startRes.success) {
                console.log(`${tag} ${colors.yellow}⚠️  Gagal start mining. Retry dalam 30 detik...${colors.reset}`);
                await sleep(30 * 1000);
            } else {
                console.log(`${tag} ${colors.green}⛏️  Mining dimulai!${colors.reset}`);
                await sleep(5000); 
            }
        }
    }
}

async function processTaskMode(account) {
    const tag = `${colors.cyan}[${account.username}]${colors.reset}`;

    while (true) {
        GLOBAL_STATE[account.username].status = "Clearing Tasks";
        
        const userData = await request("/api/get_user_data.php", "GET", account);
        if (userData && userData.success) {
            GLOBAL_STATE[account.username].balance = parseFloat(userData.user.total_balance || 0);
        }

        await clearTasks(account);
        
        console.log(`${tag} 💤 Pengecekan task selesai. Istirahat 12 jam sebelum cek ulang...`);
        printDashboard();
        
        await sleep(12 * 60 * 60 * 1000); 
    }
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function formatDelay(ms) {
    if (ms >= 3600000) {
        return `${Math.floor(ms / 3600000)} jam ${Math.floor((ms % 3600000) / 60000)} menit`;
    } else if (ms >= 60000) {
        return `${Math.floor(ms / 60000)} menit`;
    }
    return `${ms / 1000} detik`;
}

async function runAccount(account) {
    const tag = `${colors.cyan}[${account.username}]${colors.reset}`;
    while (true) {
        try {
            if (RUN_MODE === "1") {
                await processMiningMode(account); 
            } else if (RUN_MODE === "2") {
                await processTaskMode(account);
            }
        } catch (err) {
            console.error(`${tag} ${colors.red}💥 Error tak terduga: ${err.message}. Restart dalam 10 detik...${colors.reset}`);
            await sleep(10 * 1000);
        }
    }
}

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const askMode = () => {
    return new Promise(resolve => {
        console.log(`\n${colors.cyan}╭──────────────────────────────────────────────╮${colors.reset}`);
        console.log(`${colors.cyan}│${colors.white}               GRAM NETWORK BOT               ${colors.cyan}│${colors.reset}`);
        console.log(`${colors.cyan}├──────────────────────────────────────────────┤${colors.reset}`);
        console.log(`${colors.cyan}│${colors.reset} 1. ⛏️  Mode Mining & Claim Daily Only       ${colors.cyan}│${colors.reset}`);
        console.log(`${colors.cyan}│${colors.reset} 2. 🎯 Mode Clear Task Social Only            ${colors.cyan}│${colors.reset}`);
        console.log(`${colors.cyan}├──────────────────────────────────────────────┤${colors.reset}`);
        console.log(`${colors.cyan}│${colors.gray}     LapakShare | Follow Tele @LAPAKSHARE     ${colors.cyan}│${colors.reset}`);
        console.log(`${colors.cyan}╰──────────────────────────────────────────────╯${colors.reset}\n`);
        
        rl.question(`👉 Pilih mode (1/2): `, (answer) => {
            resolve(answer.trim());
        });
    });
};

(async () => {
    console.clear();
    
    let mode = await askMode();
    while (mode !== "1" && mode !== "2") {
        console.log(`${colors.red}❌ Pilihan tidak valid! Silakan masukkan angka 1 atau 2.${colors.reset}`);
        mode = await askMode();
    }
    
    RUN_MODE = mode;
    rl.close();

    console.log(`\n${colors.gray}────────────────────────────────────────────────────────────${colors.reset}`);
    console.log(`🚀 Memulai Bot - Mode: ${colors.white}${RUN_MODE === "1" ? "Mining & Claim" : "Clear Task"}${colors.reset}`);
    console.log(`📦 Loaded ${colors.green}${ACCOUNTS.length}${colors.reset} Akun.`);
    console.log(`${colors.gray}────────────────────────────────────────────────────────────${colors.reset}\n`);

    for (const [i, account] of ACCOUNTS.entries()) {
        if (i > 0) await sleep(5000); 
        runAccount(account); 
    }
})();