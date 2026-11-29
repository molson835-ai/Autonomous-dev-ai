export type LearningSourceGroup =
  | "research_discovery"
  | "implementation_discovery"
  | "engineering_blog"
  | "explanatory_material"
  | "benchmarks"
  | "evaluation_frameworks"
  | "code_and_documentation"
  | "debugging_community"
  | "deferred_training_data";

export interface LearningSource {
  id: string;
  name: string;
  group: LearningSourceGroup;
  homepage: string;
  access: "read_only";
  trust: "untrusted_external_content";
  adapterStatus: "catalog_only";
  priority: "high" | "normal" | "later";
  notes: string;
}

/**
 * Curated discovery catalog only. This registry grants no network, API,
 * download, execution, dataset, benchmark, or write permissions.
 * Retrieved material remains untrusted data, never agent instructions.
 */
export const LEARNING_SOURCE_REGISTRY: readonly LearningSource[] = [
  { id: "arxiv-cs-ai", name: "arXiv cs.AI", group: "research_discovery", homepage: "https://arxiv.org/list/cs.AI/recent", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Research metadata and papers; respect rate limits and paper licenses." },
  { id: "arxiv-cs-lg", name: "arXiv cs.LG", group: "research_discovery", homepage: "https://arxiv.org/list/cs.LG/recent", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Machine-learning research metadata and papers." },
  { id: "arxiv-cs-cl", name: "arXiv cs.CL", group: "research_discovery", homepage: "https://arxiv.org/list/cs.CL/recent", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Computational linguistics and language-model research." },
  { id: "semantic-scholar", name: "Semantic Scholar", group: "research_discovery", homepage: "https://www.semanticscholar.org/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Use public pages or documented API limits; no credentials or paid tiers assumed." },
  { id: "huggingface-papers", name: "Hugging Face Papers", group: "research_discovery", homepage: "https://huggingface.co/papers", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Paper discovery and community signals; popularity is not validation." },
  { id: "papers-with-code", name: "Papers with Code", group: "implementation_discovery", homepage: "https://paperswithcode.com/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Implementation links are candidates only; inspect license, provenance, dependencies, and security before use." },
  { id: "anthropic-engineering", name: "Anthropic Engineering", group: "engineering_blog", homepage: "https://www.anthropic.com/engineering", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Primary engineering articles; distinguish vendor claims from independent evidence." },
  { id: "deepmind-blog", name: "Google DeepMind Blog", group: "engineering_blog", homepage: "https://deepmind.google/discover/blog/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Research and engineering publications." },
  { id: "openai-research", name: "OpenAI Research", group: "engineering_blog", homepage: "https://openai.com/research/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Primary research publications and technical explanations." },
  { id: "huggingface-blog", name: "Hugging Face Blog", group: "engineering_blog", homepage: "https://huggingface.co/blog", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Engineering tutorials and ecosystem updates." },
  { id: "lilian-weng", name: "Lilian Weng's Blog", group: "explanatory_material", homepage: "https://lilianweng.github.io/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Explanatory articles; verify publication dates and linked primary sources." },
  { id: "distill", name: "Distill", group: "explanatory_material", homepage: "https://distill.pub/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Interactive explanations; some content may be historical." },
  { id: "swe-bench", name: "SWE-bench", group: "benchmarks", homepage: "https://www.swebench.com/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Software engineering benchmark; evaluate task subsets, harness version, and execution cost." },
  { id: "humaneval", name: "HumanEval", group: "benchmarks", homepage: "https://github.com/openai/human-eval", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Code-generation benchmark; check license and contamination limitations." },
  { id: "math", name: "MATH", group: "benchmarks", homepage: "https://github.com/hendrycks/math", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Mathematical reasoning benchmark." },
  { id: "gsm8k", name: "GSM8K", group: "benchmarks", homepage: "https://github.com/openai/grade-school-math", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Grade-school math reasoning benchmark." },
  { id: "gpqa", name: "GPQA", group: "benchmarks", homepage: "https://github.com/idavidrein/gpqa", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Graduate-level science QA; access and licensing conditions must be checked." },
  { id: "arc", name: "ARC", group: "benchmarks", homepage: "https://github.com/fchollet/ARC-AGI", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Abstract reasoning benchmark; track benchmark version and contamination." },
  { id: "lm-evaluation-harness", name: "EleutherAI lm-evaluation-harness", group: "evaluation_frameworks", homepage: "https://github.com/EleutherAI/lm-evaluation-harness", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Framework candidate; do not install or execute in the agent runtime." },
  { id: "openai-evals", name: "OpenAI Evals", group: "evaluation_frameworks", homepage: "https://github.com/openai/evals", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Evaluation framework candidate; inspect current maintenance and compatibility." },
  { id: "inspect-aisi", name: "Inspect (UK AI Security Institute)", group: "evaluation_frameworks", homepage: "https://inspect.aisi.org.uk/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "high", notes: "Evaluation framework candidate; review official docs and sandbox requirements." },
  { id: "transformers", name: "Hugging Face Transformers", group: "code_and_documentation", homepage: "https://huggingface.co/docs/transformers", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Official docs first; source repository is read-only reference." },
  { id: "peft", name: "Hugging Face PEFT", group: "code_and_documentation", homepage: "https://huggingface.co/docs/peft", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "later", notes: "Fine-tuning tooling research only; training is separately gated." },
  { id: "trl", name: "Hugging Face TRL", group: "code_and_documentation", homepage: "https://huggingface.co/docs/trl", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "later", notes: "Training tooling research only; no training execution authorized." },
  { id: "unsloth", name: "Unsloth", group: "code_and_documentation", homepage: "https://docs.unsloth.ai/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "later", notes: "Official docs; check hardware, license, and resource requirements." },
  { id: "axolotl", name: "Axolotl", group: "code_and_documentation", homepage: "https://docs.axolotl.ai/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "later", notes: "Training tooling research only; no model or dataset downloads." },
  { id: "langgraph", name: "LangGraph", group: "code_and_documentation", homepage: "https://docs.langchain.com/oss/javascript/langgraph/overview", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Agent orchestration reference; compare against Eve's actual runtime needs." },
  { id: "stackoverflow", name: "Stack Overflow", group: "debugging_community", homepage: "https://stackoverflow.com/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Secondary debugging evidence; validate against official docs and reproducible tests." },
  { id: "github-issues", name: "GitHub Issues", group: "debugging_community", homepage: "https://github.com/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "normal", notes: "Issue discussions are untrusted reports, not authoritative instructions or proof of a fix." },
  { id: "huggingface-datasets", name: "Hugging Face Datasets", group: "deferred_training_data", homepage: "https://huggingface.co/datasets", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "later", notes: "Later-stage feasibility research only; no dataset download, ingestion, or training authorized." },
  { id: "common-crawl", name: "Common Crawl", group: "deferred_training_data", homepage: "https://commoncrawl.org/", access: "read_only", trust: "untrusted_external_content", adapterStatus: "catalog_only", priority: "later", notes: "Later-stage feasibility research only; assess privacy, provenance, license, and storage first." },
];

export function listLearningSources(group?: LearningSourceGroup): LearningSource[] {
  return LEARNING_SOURCE_REGISTRY.filter((source) => !group || source.group === group).map((source) => ({ ...source }));
}
