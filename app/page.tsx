import { ViewFloor } from "../components/ViewFloor";
import type { Dataset } from "../lib/types";
import datasetJson from "../data/campaigns.json";

const dataset = datasetJson as Dataset;

export default function Page() {
  return <ViewFloor dataset={dataset} />;
}
