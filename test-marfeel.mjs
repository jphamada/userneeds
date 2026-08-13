// Native fetch will be used
async function run() {
    const loginRes = await fetch('https://api.newsroom.bi/api/user/signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: "pablohamada@lagacetasa.com.ar", password: "Supertramp0104" })
    });
    const loginData = await loginRes.json();
    const token = loginData.token;

    const dataRes = await fetch("https://api.newsroom.bi/api/dashboard/query", {
        method: "POST",
        headers: { 
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
            "dates": { "period": "preset", "preset": "today" },
            "filters": [
                { "filter": "publishDate", "op": "eq", "value": ["today"] },
                { "filter": "contentByAge", "op": "neq", "value": [0] },
                { "filter": "title", "op": "nlike", "value": ["números de oro"] }
            ],
            "groupBy": ["title", "url", "author"],
            "metrics": ["cumulativeRFV", "pageViewsTotal"],
            "order": { "metric": "cumulativeRFV", "sort": "DESC" },
            "granularity": "none",
            "discardOld": false,
            "from": 0,
            "limit": 2
        })
    });
    const data = await dataRes.json();
    console.log(JSON.stringify(data, null, 2));
}

run();
