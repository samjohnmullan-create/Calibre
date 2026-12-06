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

it("remembers the chosen art style, format and composition while preserving legacy preferences",()=>{
 expect(parseSparkPreferences(JSON.stringify({artStyle:"oil",artFormat:"square",artComposition:"wide"}))).toMatchObject({artStyle:"oil",artFormat:"square",artComposition:"wide"});
 expect(parseSparkPreferences(JSON.stringify({artStyle:"unknown",artFormat:"bad",artComposition:"bad"}))).toEqual(DEFAULT_SPARK_PREFERENCES);
});
