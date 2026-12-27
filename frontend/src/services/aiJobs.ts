import type { AxiosRequestConfig } from "axios";
import api from "./api";

const POLL_MS = 2_000;
const MAX_WAIT_MS = 5 * 60 * 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Start a slow AI request in the background and wait for its result.
 * A server without job support answers directly, which also works.
 */
export async function postAiJob<T = any>( // eslint-disable-line @typescript-eslint/no-explicit-any
  url: string,
  body: unknown,
  config: AxiosRequestConfig = {},
): Promise<T> {
  const { data } = await api.post(`${url}?background=true`, body, config);
  if (!data?.job_id) return data as T;

  const deadline = Date.now() + MAX_WAIT_MS;
  let failedPolls = 0;
  while (Date.now() < deadline) {
    await sleep(POLL_MS);
    let job;
    try {
      job = (await api.get(`/wardrobe/jobs/${data.job_id}`)).data;
      failedPolls = 0;
    } catch (err) {
      // A dropped poll is harmless; give up only if they keep failing.
      if (++failedPolls >= 5) throw err;
      continue;
    }
    if (job.status === "done") return job.result as T;
    if (job.status === "failed") throw new Error(job.error);
  }
  throw new Error("The analysis is taking too long. Please try again.");
}
