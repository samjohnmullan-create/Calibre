// @vitest-environment node
import {expect,it} from "vitest";
import ts from "typescript";
import path from "node:path";

/** Vite transpiles TypeScript without checking unresolved runtime identifiers.
 * Inspect the actual Spark server modules and every UI/route that wires them up,
 * including new pages added later, rather than maintaining a hand-written list.
 * This is a linkage check, not a claim of successful live generation. */
it("resolves Spark handler imports and identifiers across the application",()=>{
 const root=process.cwd(),config=ts.readConfigFile(path.join(root,"tsconfig.json"),ts.sys.readFile);
 if(config.error)throw Error("Could not read TypeScript configuration.");
 const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,root);
 const program=ts.createProgram(parsed.fileNames,{...parsed.options,noEmit:true,types:[...(parsed.options.types??[]),"node"]});
 const files=program.getSourceFiles().filter(file=>{
  const name=file.fileName.replace(/\\/g,"/"),source=file.text;
  return !file.isDeclarationFile&&name.includes("/src/")&&!/\/test\/|\.test\.|\.spec\.|routeTree\.gen/.test(name)&&(
   name.includes("/src/lib/ek/ai/")||name.includes("/src/routes/api/generate-")||name.endsWith("/src/routes/api/write-stream.ts")||
   /SparkButton|SparkModeSwitch|useSparkMode|@\/lib\/ek\/ai\/|\/api\/(?:generate-|write-stream)/.test(source)&&(/\/components\/|\/routes\//.test(name))
  );
 });
 const missing=new Set([2304,2305,2552,2724,2459]);
 const diagnostics=files.flatMap(file=>program.getSemanticDiagnostics(file).filter(d=>missing.has(d.code)));
 const findings=diagnostics.map(d=>{
  const at=d.file&&d.start!==undefined?d.file.getLineAndCharacterOfPosition(d.start):null;
  return (d.file?path.relative(root,d.file.fileName):"unknown")+":"+(at?at.line+1:0)+" TS"+d.code+" "+ts.flattenDiagnosticMessageText(d.messageText," ");
 });
 console.info("Spark linkage audit: "+files.length+" application files; "+findings.length+" unresolved names/imports.");
 expect(files.length).toBeGreaterThan(30);
 expect(findings).toEqual([]);
},120000);
