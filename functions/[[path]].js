/**
 * AGRI-OS Neural Control Engine (Cloudflare Pages Function)
 * Logic:
 * 1. Proxy: Bypasses UAE/Regional blocks for ThingSpeak.
 * 2. Monitor: Background AI that evaluates sensors and SENDS commands to Arduino.
 */

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);

  // --- ARDUINO & THINGSPEAK CONFIG ---
  const CHANNEL_ID = "3254588";
  const READ_KEY = "YIPXD4IMUVM0MYR5";
  const WRITE_KEY = "6M96Y707S5O4O7W8"; // Ensure this matches your Write API Key

  // --- 1. THE PROXY (For Dashboard UI) ---
  if (url.pathname === "/proxy") {
    const targetUrl = url.searchParams.get("url");
    if (!targetUrl) return new Response("Missing URL", { status: 400 });
    try {
      const response = await fetch(targetUrl);
      const res = new Response(response.body, response);
      res.headers.set("Access-Control-Allow-Origin", "*");
      return res;
    } catch (e) { return new Response(e.message, { status: 500 }); }
  }

  // --- 2. THE AI MONITOR (The "API.js" logic) ---
  // Trigger this via a Cron-job or the Dashboard Heartbeat
  if (url.pathname === "/monitor") {
    try {
      // Step A: Fetch latest telemetry from Arduino
      const tsRes = await fetch(`https://api.thingspeak.com/channels/${CHANNEL_ID}/feeds/last.json?api_key=${READ_KEY}`);
      const data = await tsRes.json();
      
      const temp = parseFloat(data.field1);
      const humidity = parseFloat(data.field2);
      const vpd = parseFloat(data.field3);

      let actions = [];
      let updateParams = "";

      /**
       * AI LOGIC MATRIX
       * We write to Field 6 (Relay 1) and Field 7 (Relay 2)
       */
      
      // Condition 1: Heat Stress (Trigger Cooling)
      if (temp > 32) {
        updateParams += "&field6=1"; // Turn on Fan
        actions.push("High Temp! Activating Cooling.");
      } else if (temp < 24) {
        updateParams += "&field6=0"; // Turn off Fan
        actions.push("Temp Stabilized. Fan Off.");
      }

      // Condition 2: Low Humidity (Trigger Misters)
      if (humidity < 50) {
        updateParams += "&field7=1"; // Turn on Pump/Mister
        actions.push("Low Humidity! Activating Misters.");
      } else if (humidity > 75) {   
        updateParams += "&field7=0";
        actions.push("Humidity Optimal. Misters Off.");
      }

      // Step B: Send Commands back to Arduino if logic triggered
      if (updateParams !== "") {
        await fetch(`https://api.thingspeak.com/update?api_key=${WRITE_KEY}${updateParams}`);
      }

      return new Response(JSON.stringify({
        status: "Neural Logic Executed",
        sensors: { temp, humidity, vpd },
        actions: actions.length > 0 ? actions : ["Environment Nominal"]
      }), { headers: { "Content-Type": "application/json" } });

    } catch (err) {
      return new Response(JSON.stringify({ error: err.message }), { status: 500 });
    }
  }

  return context.next();
}