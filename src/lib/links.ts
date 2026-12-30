export const REPO_URL = "https://github.com/filippo-fonseca/hyperpolymath-v4";
const doc = (path: string) => `${REPO_URL}/blob/HEAD/docs/${path}`;

export const DOCS = {
  connect: doc("connect/README.md"),
  claude: doc("connect/claude.md"),
  chatgpt: doc("connect/chatgpt.md"),
  grok: doc("connect/grok-bot.md"),
  other: doc("connect/other-clients.md"),
  guide: doc("AGENT-GUIDE.md"),
  tools: doc("TOOLS.md"),
  deploy: doc("DEPLOY.md"),
  webhook: doc("connect/webhook.md"),
};

/** The person who made this. */
export const AUTHOR = {
  github: "https://github.com/filippo-fonseca",
  linkedin: "https://linkedin.com/in/filippo-fonseca",
};
