import {describe,it,expect} from "vitest";
import {parseSparkPreferences,sparkPreferenceKey,DEFAULT_SPARK_PREFERENCES} from "@/lib/ek/spark-preferences";
import {TENCENT_IMAGE_MODEL} from "@/lib/ek/ai/cloud-artwork-models";
describe("Spark preferences",()=>{
 it("validates saved provider options",()=>{
 expect(parseSparkPreferences(JSON.stringify({model:TENCENT_IMAGE_MODEL,resolution:"4K",ratio:"16:9",photo:true}))).toEqual({model:TENCENT_IMAGE_MODEL,resolution:"4K",ratio:"16:9",photo:true});
 expect(parseSparkPreferences('{"model":"unknown","resolution":"8K","ratio":"99:1","photo":"true"}')).toEqual(DEFAULT_SPARK_PREFERENCES);
 expect(parseSparkPreferences("broken")).toEqual(DEFAULT_SPARK_PREFERENCES);
 });
 it("isolates artwork kinds and projects",()=>{
 expect(sparkPreferenceKey("a","portrait")).not.toBe(sparkPreferenceKey("b","portrait"));
 expect(sparkPreferenceKey("a","portrait")).not.toBe(sparkPreferenceKey("a","landscape"));
 });
});
