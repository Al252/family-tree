import { Suspense } from "react";
import { HoppingBird, PageHero } from "@/components/PageHero";
import { FamilyQuiz } from "@/components/play/FamilyQuiz";
import { getTree, loadGraph } from "@/server/tree";

export const metadata = { title: "Play" };

async function Quiz() {
  const tree = await getTree();
  const data = await loadGraph(tree.id);
  return <FamilyQuiz people={data.people} families={data.families} />;
}

export default function PlayPage() {
  return (
    <main>
      <PageHero title="Who’s who in the tree?" field="coral" birds={["Quizmaster", "Clever clogs", "Know-it-all"]}>
        <p>Eight quick questions about your own family. New ones every time.</p>
      </PageHero>
      <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-10 md:px-8">
        <Suspense fallback={<HoppingBird />}>
          <Quiz />
        </Suspense>
      </div>
    </main>
  );
}
