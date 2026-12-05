const jsonResponse = (body, init = {}) =>
  new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: { "content-type": "application/json" },
  });

globalThis.fetch = async (url, init = {}) => {
  let parsedUrl;
  try { parsedUrl = new URL(String(url)); } catch { parsedUrl = new URL("http://localhost"); }
  const href = parsedUrl.href;

  if (parsedUrl.pathname.endsWith("corpus-style-model.json")) {
    return new Response("not found", { status: 404 });
  }

  // Homelab fork: the only reachable upstream is the in-cluster LiteLLM proxy
  // (OpenAI-compatible chat completions).
  if (parsedUrl.hostname === "litellm.ai-proxy.svc.cluster.local") {
    const body = typeof init.body === "string" ? JSON.parse(init.body) : {};
    const prompt = (body?.messages || []).map((m) => m?.content || "").join("\n");

    return jsonResponse({
      choices: [
        {
          message: {
            role: "assistant",
            content: prompt.includes("__PROTECT_")
              ? "This rewritten paragraph keeps __PROTECT_0__ intact. It reads naturally now."
              : "This rewritten paragraph keeps its meaning intact. It reads naturally now.",
          },
        },
      ],
    });
  }

  return jsonResponse(
    { error: { message: `Unexpected mocked fetch URL: ${href}` } },
    { status: 500 },
  );
};
