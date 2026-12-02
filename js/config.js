window.AtelierConfig = {
  apiUrl: (window.AtelierRuntime?.apiUrl || "http://127.0.0.1:8001").replace(/\/+$/, ""),
  // conversation « Créer un projet » : moteur givaudan-ai-challenge (brief LLM + recommandation hybride)
  chatUrl: (window.AtelierRuntime?.chatUrl || "http://127.0.0.1:8000").replace(/\/+$/, ""),
  chatTimeoutMs: 90000,
  importTimeoutMs: 90000,
  healthTimeoutMs: 4500,
};
