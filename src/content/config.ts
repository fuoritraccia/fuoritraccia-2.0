import { defineCollection, z } from "astro:content";

const generi = defineCollection({
  type: "content",
  schema: z.object({
    name: z.string(),
    tagline: z.string(),
    moodPrompt: z.string(),
    highlights: z
      .array(
        z.object({
          artist: z.string(),
          title: z.string(),
          year: z.string(),
        })
      )
      .max(6),
  }),
});

const blog = defineCollection({
  type: "content",
  schema: z.object({
    title: z.string(),
    excerpt: z.string(),
    publishedAt: z.date(),
    cover: z.string().optional(),
  }),
});

const archivio = defineCollection({
  type: "content",
  schema: z.object({
    artist: z.string(),
    title: z.string(),
    genre: z.string(),
    year: z.string(),
    description: z.string(),
    featuredAt: z.date(),
  }),
});

export const collections = { generi, blog, archivio };
