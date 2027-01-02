"use client";

import { useSyncExternalStore } from "react";
import { boardIds, showBoard, watchBoards } from "@/lib/board-view";
import type { ProjectWithCounts } from "@/lib/dashboard-types";
import { STAGES, type Stage } from "@/lib/drag";
import { play } from "@/lib/sounds";
import { useApp } from "./context";
import { drop } from "./drag";
import { AddTask, TaskRow, byDue } from "./tasks";

export const useBoard = (id: string) => useSyncExternalStore(watchBoards, boardIds, () => "").split(",").includes(id);

/** List or board, side by side. */
export function BoardSwitch({ id, on }: { id: string; on: boolean }) {
  const pick = (board: boolean) => {
    play("click");
    showBoard(id, board);
  };
  return (
    <div className="pills" role="group" aria-label="Show tasks as">
      <button type="button" className="btn small" aria-pressed={!on} onClick={() => pick(false)}>
        List
      </button>
      <button type="button" className="btn small" aria-pressed={on} onClick={() => pick(true)}>
        Board
      </button>
    </div>
  );
}

/** A project's tasks in three columns. Drag one across to change where it stands. */
export function Board({ project }: { project: ProjectWithCounts }) {
  const { data } = useApp();
  const mine = [...data.openTasks.filter((t) => t.project_id === project.id).sort(byDue), ...data.doneTasks.filter((t) => t.project_id === project.id)];
  return (
    <div className="board">
      {(Object.keys(STAGES) as Stage[]).map((stage) => {
        const tasks = mine.filter((t) => t.status === stage);
        return (
          <section key={stage} className="stage" aria-label={STAGES[stage]} {...drop("stage", stage)}>
            <h3>
              {STAGES[stage]} <span className="quiet">{tasks.length || ""}</span>
            </h3>
            <div className="cards">
              {tasks.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
              {stage === "todo" && <AddTask project={project} />}
              {stage === "doing" && !tasks.length && <p className="quiet">Drag a task here when you start it.</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
