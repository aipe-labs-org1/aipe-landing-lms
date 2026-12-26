import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parsePath, dayLessons, type PublishedIndex } from "../lib/path-logic.ts";
import { getCourse, getLesson } from "../lib/content.ts";
import { getLessonAssetsFor } from "../lib/assets.ts";

const path = parsePath(JSON.parse(readFileSync("content/cohort-1-path.json","utf8")));
test("both routes resolve the two short tracks without duplicate legacy assignments", async () => {
  const team: PublishedIndex = new Map();
  for (const track of ["scaling-your-app", "marketing-your-app"]) {
    const course = await getCourse(track,{drafts:true});
    assert.equal(course?.lessons.length,14);
    const assets = await getLessonAssetsFor(track,{drafts:true});
    const visible = await getLessonAssetsFor(track);
    for (const meta of course!.lessons) {
      const lesson = await getLesson(track,meta.slug,{drafts:true});
      assert.ok(lesson?.quiz.length && lesson.checklist.length);
      assert.ok(!lesson.steps.includes("github"));
      const file = "AIPE-Labs-Product-Launch-Workbook.xlsx";
      assert.ok(!assets.has(meta.slug+".csv"));
      assert.ok(!visible.has(meta.slug+".csv"));
      assert.ok(lesson.practical?.includes("/learn/assets/scaling-your-app/AIPE-Labs-Product-Launch-Workbook.xlsx"));
      const prefix = track.startsWith("scaling") ? "S" : "M";
      assert.ok(lesson.practical?.includes(prefix + String(meta.day).padStart(2,"0") + "_"));
      if (track==="scaling-your-app" && meta.day===1) {
        assert.ok(assets.has(file));
        assert.equal(visible.has(file),meta.status==="ready");
        assert.equal(readFileSync("content/"+track+"/assets/"+file).subarray(0,2).toString(),"PK");
      }
      team.set(meta.id,{id:meta.id,title:meta.title,steps:meta.steps});
    }
  }
  for (const d of path.days) {
    const old = d.lessons.any.filter(id=>!id.includes("-your-app/"));
    const index: PublishedIndex = new Map();
    for(const id of old) index.set(id,{id,title:id,steps:["content"]});
    for(const route of ["codex","claude"] as const) {
      assert.deepEqual(dayLessons(d,route,index).required,old);
      const ids=dayLessons(d,route,new Map([...index,...team])).required;
      assert.deepEqual(ids,["scaling","marketing"].map(t=>t+"-your-app/day-"+String(d.day).padStart(2,"0")));
    }
  }
});
