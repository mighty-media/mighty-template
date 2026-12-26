/**
 * The free reviewers of the AI review: who they are, in which order they are asked and with which
 * request. All of them speak the OpenAI format. No network here, so that all of it is tested.
 */
import { freeModels, type Review } from "./review.ts";

export type Environment = Readonly<Record<string, string | undefined>>;

export interface Request {
  readonly url: string;
  /** The model asked for; where it is a list, the answer says which one replied. */
  readonly model: string;
  /** Everything but the messages. */
  readonly body: Readonly<Record<string, unknown>>;
}

export interface Service {
  readonly name: string;
  readonly key: string;
  /** Room for the diff, in characters. */
  readonly diffChars: number;
  /** All rules, or only the start of the review rules where a request has to stay small. */
  readonly rules: "all" | "short";
  /** Throws when a setting cannot work, so that the comment says why. */
  readonly request: () => Request;
}

interface Offer extends Omit<Service, "key" | "request"> {
  /** `undefined` while the reviewer is not set up. */
  readonly key: (env: Environment) => string | undefined;
  readonly request: (env: Environment) => Request;
}

/** For the models that can read a whole pull request. */
export const LONG_DIFF_CHARS = 300_000;
/** The free Groq tier allows 8,000 tokens a minute, which includes the answer. */
const GROQ_DIFF_CHARS = 14_000;
const GROQ_ANSWER_TOKENS = 2000;
/** Reasoning counts into the answer, so it gets room to think. */
const ANSWER_TOKENS = 16_000;

/** A request for one model; `answer` is what this service calls its limits and formats. */
function single(url: string, model: string, answer: Record<string, unknown>): Request {
  return { url, model, body: { model, ...answer } };
}

/** In the order in which they are asked; each runs a model of its own. */
const OFFERS: readonly Offer[] = [
  {
    name: "Groq",
    diffChars: GROQ_DIFF_CHARS,
    rules: "short",
    key: (env) => env.GROQ_API_KEY,
    request: (env) =>
      single(
        "https://api.groq.com/openai/v1/chat/completions",
        env.GROQ_MODEL || "openai/gpt-oss-120b",
        {
          temperature: 0,
          max_completion_tokens: GROQ_ANSWER_TOKENS,
          response_format: { type: "json_object" },
        },
      ),
  },
  {
    name: "OpenRouter",
    diffChars: LONG_DIFF_CHARS,
    rules: "all",
    key: (env) => env.OPENROUTER_API_KEY,
    request: (env) => {
      const models = freeModels(env.OPENROUTER_MODELS);
      const [first] = models;
      if (!first) throw new Error("OPENROUTER_MODELS names no free model (ending in :free)");
      return {
        url: "https://openrouter.ai/api/v1/chat/completions",
        model: first,
        // OpenRouter itself moves on to the next model when one is busy.
        body: {
          models,
          temperature: 0,
          max_completion_tokens: ANSWER_TOKENS,
          reasoning: { effort: "high" },
          response_format: { type: "json_object" },
        },
      };
    },
  },
  {
    name: "NVIDIA",
    diffChars: LONG_DIFF_CHARS,
    rules: "all",
    key: (env) => env.NVIDIA_API_KEY,
    // NVIDIA refuses fields it does not know, `response_format` among them. The model keeps its own
    // recommended sampling.
    request: (env) =>
      single(
        "https://integrate.api.nvidia.com/v1/chat/completions",
        env.NVIDIA_MODEL || "minimaxai/minimax-m3.1-flash",
        { max_tokens: ANSWER_TOKENS },
      ),
  },
  {
    name: "Cloudflare",
    diffChars: LONG_DIFF_CHARS,
    rules: "all",
    key: (env) => (env.CLOUDFLARE_ACCOUNT_ID ? env.CLOUDFLARE_API_TOKEN : undefined),
    request: (env) => {
      // It becomes part of the address: a token pasted here by mistake must not travel there.
      const account = env.CLOUDFLARE_ACCOUNT_ID ?? "";
      if (!/^[0-9a-f]{32}$/i.test(account)) {
        throw new Error("CLOUDFLARE_ACCOUNT_ID is not an account id (32 hex digits)");
      }
      // Its JSON mode covers only a few models, so the prompt alone asks for JSON.
      return single(
        `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`,
        env.CLOUDFLARE_MODEL || "@cf/zai-org/glm-4.7-flash",
        { temperature: 0, max_completion_tokens: ANSWER_TOKENS },
      );
    },
  },
];

/** The free reviewers that are set up, in the order in which they are asked. */
export const freeServices = (env: Environment): Service[] =>
  OFFERS.flatMap(({ key, request, ...offer }) => {
    const secret = key(env);
    return secret ? [{ ...offer, key: secret, request: () => request(env) }] : [];
  });

/**
 * Asks in order until `wanted` reviewers have given a verdict: the first ones at once, then one more
 * for each that gave none. Returns the reviews of those asked, in their order.
 */
export async function inTurn<Reviewer>(
  reviewers: readonly Reviewer[],
  wanted: number,
  ask: (reviewer: Reviewer) => Promise<Review>,
): Promise<Review[]> {
  const reviews: Review[] = [];
  while (reviews.length < reviewers.length) {
    const missing = wanted - reviews.filter((review) => review.verdict).length;
    if (missing <= 0) break;
    const next = reviewers.slice(reviews.length, reviews.length + missing);
    reviews.push(...(await Promise.all(next.map((reviewer) => ask(reviewer)))));
  }
  return reviews;
}

const SECRETS = [
  "GROQ_API_KEY",
  "OPENROUTER_API_KEY",
  "NVIDIA_API_KEY",
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_ACCOUNT_ID",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_API_KEY",
];

/** The comment and the logs are public: no key or account id may show up in an error there. */
export const withoutSecrets = (text: string, env: Environment): string =>
  SECRETS.reduce((clean, name) => {
    const secret = env[name];
    return secret ? clean.split(secret).join("…") : clean;
  }, text);

/**
 * Asks every free reviewer that is set up, so that a reserve's key is known to work before it is
 * needed.
 */
export async function probe(env: Environment, ask: (service: Service) => Promise<string>) {
  const services = freeServices(env);
  if (!services.length) return { passed: false, lines: ["No free reviewer is set up"] };
  let passed = true;
  const lines = await Promise.all(
    services.map(async (service) => {
      try {
        return `${service.name} answers: ${await ask(service)}`;
      } catch (error) {
        passed = false;
        const message = error instanceof Error ? error.message : String(error);
        return `${service.name} does not answer: ${withoutSecrets(message, env)}`;
      }
    }),
  );
  return { passed, lines };
}
