import {useEffect,useState} from "react";
import {readSparkPreferences,writeSparkPreferences,DEFAULT_SPARK_PREFERENCES,type SparkPreferences} from "@/lib/ek/spark-preferences";
/** Hydrate after mount, never persist stale settings into another project or artwork kind. */
export function useSparkPreferences(key:string){
 const [state,setState]=useState<{key:string;value:SparkPreferences}|null>(null);
 useEffect(()=>{setState({key,value:readSparkPreferences(key)});},[key]);
 const value=state?.key===key?state.value:DEFAULT_SPARK_PREFERENCES;
 function update(patch:Partial<SparkPreferences>){
  setState(previous=>({key,value:{...(previous?.key===key?previous.value:readSparkPreferences(key)),...patch}}));
 }
 useEffect(()=>{if(state?.key===key)writeSparkPreferences(key,state.value);},[key,state]);
 return {value,update};
}
