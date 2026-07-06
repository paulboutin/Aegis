import fs from "node:fs/promises";
import path from "node:path";

import { skillManifestSchema } from "../shared/contracts";
import { SkillManifest } from "../shared/types";

export class SkillRegistry {
  private readonly cache = new Map<string, SkillManifest>();
  private cachedList?: SkillManifest[];

  public constructor(private readonly skillDirectory: string) {}

  public async list(): Promise<SkillManifest[]> {
    if (this.cachedList) {
      return this.cachedList;
    }

    const entries = await fs.readdir(this.skillDirectory, { withFileTypes: true }).catch(() => []);
    const skills: SkillManifest[] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".skill.json")) {
        continue;
      }

      const raw = await fs.readFile(path.join(this.skillDirectory, entry.name), "utf8");
      const manifest = skillManifestSchema.parse(JSON.parse(raw)) as SkillManifest;
      this.cache.set(manifest.id, manifest);
      skills.push(manifest);
    }

    this.cachedList = skills.sort((left, right) => left.id.localeCompare(right.id));
    return this.cachedList;
  }

  public async get(id: string): Promise<SkillManifest> {
    if (this.cache.has(id)) {
      return this.cache.get(id)!;
    }

    const skills = await this.list();
    const skill = skills.find((candidate) => candidate.id === id);

    if (!skill) {
      throw new Error(`Unknown skill: ${id}`);
    }

    return skill;
  }

  public async upsert(manifest: SkillManifest, options: { overwrite?: boolean } = {}): Promise<SkillManifest> {
    const parsed = skillManifestSchema.parse(manifest) as SkillManifest;
    const filename = `${parsed.id}.skill.json`;
    const target = path.join(this.skillDirectory, filename);
    const resolvedDirectory = path.resolve(this.skillDirectory);
    const resolvedTarget = path.resolve(target);
    if (!resolvedTarget.startsWith(`${resolvedDirectory}${path.sep}`)) {
      throw new Error(`Invalid skill id: ${parsed.id}`);
    }

    const existing = await fs.stat(resolvedTarget).catch(() => undefined);
    if (existing && !options.overwrite) {
      throw new Error(`Skill already exists: ${parsed.id}`);
    }

    await fs.mkdir(this.skillDirectory, { recursive: true });
    await fs.writeFile(resolvedTarget, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
    this.cache.clear();
    this.cachedList = undefined;
    return parsed;
  }
}

export function createSkillRegistry(skillDirectory: string): SkillRegistry {
  return new SkillRegistry(skillDirectory);
}
