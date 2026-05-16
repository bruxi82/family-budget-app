document.addEventListener("DOMContentLoaded", () => {
    // მიმდინარე თარიღის ავტომატური ჩასმა ფორმაში
    document.getElementById("t-date").value = new Date().toISOString().split('T')[0];

    let expenseChart = null;
    let cachedChartData = null; // ბექენდიდან წამოღებული მონაცემების ქეში
    let currentChartMode = "expense"; // "expense" ან "income"

    // ინიციალიზაცია და მონაცემების ჩატვირთვა
    loadDashboard();

    // ფორმების ივენთები
    document.getElementById("category-form").addEventListener("submit", createCategory);
    document.getElementById("transaction-form").addEventListener("submit", createTransaction);

    // ტოგლი ღილაკების ივენთები
    const btnExpense = document.getElementById("btn-chart-expense");
    const btnIncome = document.getElementById("btn-chart-income");

    btnExpense.addEventListener("click", () => {
        switchChartMode("expense");
    });

    btnIncome.addEventListener("click", () => {
        switchChartMode("income");
    });

    // მთავარი ფუნქცია მონაცემების განახლებისთვის
    async function loadDashboard() {
        await Promise.all([
            fetchSummary(),
            fetchCategories(),
            fetchTransactions()
        ]);
    }

    // რეზიუმესა და დიაგრამის ჩატვირთვა
    async function fetchSummary() {
        try {
            const response = await fetch("/api/summary");
            const data = await response.json();

            // ბარათების განახლება
            document.getElementById("balance-amount").innerText = `${data.current_balance.toFixed(2)} ₾`;
            document.getElementById("income-amount").innerText = `+${data.total_income.toFixed(2)} ₾`;
            document.getElementById("expense-amount").innerText = `-${data.total_expense.toFixed(2)} ₾`;

            // ბალანსის ფერის ლოგიკა
            const balanceEl = document.getElementById("balance-amount");
            if (data.current_balance < 0) {
                balanceEl.className = "text-3xl font-bold mt-2 text-rose-500";
            } else if (data.current_balance > 0) {
                balanceEl.className = "text-3xl font-bold mt-2 text-emerald-400";
            } else {
                balanceEl.className = "text-3xl font-bold mt-2 text-zinc-100";
            }

            // მონაცემების შენახვა ლოკალურად რე-რენდერისთვის
            cachedChartData = data;

            // გრაფიკის დახატვა მიმდინარე რეჟიმის მიხედვით
            renderChartBasedOnMode();

        } catch (error) {
            console.error("შეცდომა summary-ის წაკითხვისას:", error);
        }
    }

    // რეჟიმების გადართვა (ხარჯი <-> შემოსავალი)
    function switchChartMode(mode) {
        if (currentChartMode === mode) return;
        currentChartMode = mode;

        if (mode === "expense") {
            btnExpense.className = "px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all bg-zinc-800 text-zinc-100 shadow";
            btnIncome.className = "px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all text-zinc-400 hover:text-zinc-200";
            document.getElementById("chart-title").innerHTML = `<i class="fa-solid fa-chart-pie text-indigo-400"></i> ხარჯების სტრუქტურა`;
            document.getElementById("chart-desc").innerText = "მიმდინარე ხარჯების გადანაწილება კატეგორიების მიხედვით";
        } else {
            btnIncome.className = "px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all bg-zinc-800 text-zinc-100 shadow";
            btnExpense.className = "px-4 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all text-zinc-400 hover:text-zinc-200";
            document.getElementById("chart-title").innerHTML = `<i class="fa-solid fa-chart-pie text-emerald-400"></i> შემოსავლების სტრუქტურა`;
            document.getElementById("chart-desc").innerText = "მიმდინარე შემოსავლების გადანაწილება კატეგორიების მიხედვით";
        }

        renderChartBasedOnMode();
    }

    // მონაცემების მომზადება მიმდინარე რეჟიმისთვის
    function renderChartBasedOnMode() {
        if (!cachedChartData) return;

        if (currentChartMode === "expense") {
            // ხარჯების ძველი ლოგიკა (მოდის პირდაპირ API-დან)
            renderChart(cachedChartData.chart_data, "expense");
        } else {
            // შემოსავლების დინამიკური გაფილტვრა კლიენტზე (რომ ბექენდი არ გადავტვირთოთ)
            // ბექენდიდან წამოღებული ყველა ტრანზაქციიდან ვაჯამებთ მხოლოდ შემოსავლებს კატეგორიებად
            const incomeByCategory = {};
            
            // ამისთვის ვიყენებთ ცხრილის მონაცემებს ან შეგვიძლია გადავუაროთ cachedChartData-ს თუ API-ს შევცვლიდით,
            // მაგრამ ყველაზე მარტივი და სწრაფია ლოკალური აგრეგაცია:
            const transactionsTable = document.getElementById("transactions-table-body");
            
            // ალტერნატივა: რადგან API-დან summary-ში მხოლოდ ხარჯები გვაქვს, გამოვიყენოთ ტრანზაქციების ისტორიის ლოგიკა.
            // თუმცა, მოდი პირდაპირ `cachedChartData`-ში ხარჯების სტრუქტურა გვაქვს, ხოლო შემოსავლისთვის რეალურ დროში დავითვალოთ:
            renderIncomeChart();
        }
    }

    // სპეციალური ფუნქცია შემოსავლების გრაფიკის ასაწყობად
    async function renderIncomeChart() {
        try {
            // იმისთვის რომ ზუსტი მონაცემები გვქონდეს, ტრანზაქციების სიიდან ამოვკრიფოთ შემოსავლები
            const response = await fetch("/api/transactions");
            const transactions = await response.json();
            
            const incomeData = {};
            transactions.forEach(t => {
                if (t.category.type === "income") {
                    incomeData[t.category.name] = (incomeData[t.category.name] || 0) + t.amount;
                }
            });

            const chartData = {
                labels: Object.keys(incomeData),
                values: Object.values(incomeData)
            };

            renderChart(chartData, "income");
        } catch (e) {
            console.error(e);
        }
    }

    // კატეგორიების სელექტის განახლება
    async function fetchCategories() {
        try {
            const response = await fetch("/api/categories");
            const categories = await response.json();
            const selectEl = document.getElementById("t-category");

            selectEl.innerHTML = "";
            categories.forEach(cat => {
                const option = document.createElement("option");
                option.value = cat.id;
                option.innerText = `${cat.name} (${cat.type === 'income' ? 'შემოსავალი' : 'ხარჯი'})`;
                selectEl.appendChild(option);
            });
        } catch (error) {
            console.error("შეცდომა კატეგორიების ჩატვირთვისას:", error);
        }
    }

    // ტრანზაქციების ისტორიის ცხრილის განახლება
    async function fetchTransactions() {
        try {
            const response = await fetch("/api/transactions");
            const transactions = await response.json();
            const tbody = document.getElementById("transactions-table-body");

            tbody.innerHTML = "";

            if (transactions.length === 0) {
                tbody.innerHTML = `<tr><td colspan="5" class="px-6 py-8 text-center text-zinc-500">ტრანზაქციები ვერ მოიძებნა</td></tr>`;
                return;
            }

            transactions.forEach(t => {
                const tr = document.createElement("tr");
                tr.className = "table-row-effect transition-colors";

                const isIncome = t.category.type === "income";
                const amountClass = isIncome ? "text-emerald-400 font-medium" : "text-rose-400 font-medium";
                const amountPrefix = isIncome ? "+" : "-";

                tr.innerHTML = `
                    <td class="px-6 py-4 whitespace-nowrap text-zinc-400 text-xs">${t.date}</td>
                    <td class="px-6 py-4 font-medium text-zinc-200">${t.description || '-'}</td>
                    <td class="px-6 py-4">
                        <span class="px-2.5 py-0.5 rounded-full text-xs font-medium border ${isIncome ? 'bg-emerald-500/5 text-emerald-400 border-emerald-500/10' : 'bg-rose-500/5 text-rose-400 border-rose-500/10'}">
                            ${t.category.name}
                        </span>
                    </td>
                    <td class="px-6 py-4 text-right whitespace-nowrap ${amountClass}">${amountPrefix}${t.amount.toFixed(2)} ₾</td>
                    <td class="px-6 py-4 text-center">
                        <button data-id="${t.id}" class="delete-btn text-zinc-500 hover:text-rose-400 p-1 cursor-pointer transition-colors">
                            <i class="fa-regular fa-trash-can"></i>
                        </button>
                    </td>
                `;
                tbody.appendChild(tr);
            });

            // წაშლის ღილაკებზე ივენთების მიბმა
            document.querySelectorAll(".delete-btn").forEach(btn => {
                btn.addEventListener("click", deleteTransaction);
            });

        } catch (error) {
            console.error("შეცდომა ტრანზაქციების ჩატვირთვისას:", error);
        }
    }

    // ახალი კატეგორიის შექმნა
    async function createCategory(e) {
        e.preventDefault();
        const name = document.getElementById("c-name").value.trim();
        const type = document.querySelector('input[name="c-type"]:checked').value;

        try {
            const response = await fetch("/api/categories", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, type })
            });

            if (response.ok) {
                document.getElementById("c-name").value = "";
                await loadDashboard();
            } else {
                const err = await response.json();
                alert(`შეცდომა: ${err.detail}`);
            }
        } catch (error) {
            console.error("კატეგორიის შექმნის შეცდომა:", error);
        }
    }

    // ახალი ტრანზაქციის შექმნა
    async function createTransaction(e) {
        e.preventDefault();
        const amount = parseFloat(document.getElementById("t-amount").value);
        const category_id = parseInt(document.getElementById("t-category").value);
        const date = document.getElementById("t-date").value;
        const description = document.getElementById("t-desc").value.trim();

        if (isNaN(category_id)) {
            alert("გთხოვთ, ჯერ შექმნათ შესაბამისი კატეგორია!");
            return;
        }

        try {
            const response = await fetch("/api/transactions", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ amount, category_id, date, description: description || null })
            });

            if (response.ok) {
                document.getElementById("t-amount").value = "";
                document.getElementById("t-desc").value = "";
                await loadDashboard();
            } else {
                const err = await response.json();
                alert(`შეცდომა: ${err.detail}`);
            }
        } catch (error) {
            console.error("ტრანზაქციის შექმნის შეცდომა:", error);
        }
    }

    // ტრანზაქციის წაშლა
    async function deleteTransaction(e) {
        const btn = e.currentTarget;
        const id = btn.getAttribute("data-id");

        if (confirm("ნამდვილად გსურთ ამ ტრანზაქციის წაშლა?")) {
            try {
                const response = await fetch(`/api/transactions/${id}`, { method: "DELETE" });
                if (response.ok) {
                    await loadDashboard();
                }
            } catch (error) {
                console.error("ტრანზაქციის წაშლის შეცდომა:", error);
            }
        }
    }

    // Chart.js გრაფიკის ხატვა და რე-რენდერი (მოდის მიხედვით)
    function renderChart(chartData, mode = "expense") {
        const canvas = document.getElementById("expenseChart");
        if (!canvas) return;

        const ctx = canvas.getContext("2d");

        if (expenseChart) {
            expenseChart.destroy();
        }

        if (!chartData.labels || chartData.labels.length === 0) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }

        // ფერების პალიტრა რეჟიმების მიხედვით
        const expenseColors = ['#6366f1', '#3b82f6', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6'];
        const incomeColors = ['#10b981', '#059669', '#34d399', '#065f46', '#a7f3d0', '#115e59'];

        const currentPalette = (mode === "expense") ? expenseColors : incomeColors;

        expenseChart = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: chartData.labels,
                datasets: [{
                    data: chartData.values,
                    backgroundColor: currentPalette,
                    borderWidth: 2,
                    borderColor: '#141416', // შეესაბამება ბარათის ახალ ფონს
                    hoverOffset: 6,
                    cutout: '65%' // <-- ეს ხაზი ჩაამატე! წრეს გახდის უფრო სქელს და გამოკვეთილს
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'right',
                        labels: {
                            color: '#f4f4f5', // უფრო კაშკაშა თეთრი ტექსტი ლეგენდისთვის
                            font: { family: 'system-ui', size: 13, weight: '500' },
                            boxWidth: 12,
                            padding: 20
                        }
                    },
                    tooltip: {
                        backgroundColor: '#18181b',
                        titleColor: '#f4f4f5',
                        bodyColor: '#f4f4f5',
                        borderColor: 'rgba(255,255,255,0.1)',
                        borderWidth: 1,
                        padding: 10,
                        callbacks: {
                            label: function(context) {
                                return ` ${context.label}: ${context.raw.toFixed(2)} ₾`;
                            }
                        }
                    }
                }
            }
        });
    }
});