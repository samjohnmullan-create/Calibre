import {worldMaskType,type WorldMaskType} from './atlas-world-masks';
/** Natural-value guidance for photo-style image editors. Semantic mask
 * colours remain unchanged in the editor, signature and ownership raster. */
const terrain:Partial<Record<WorldMaskType,string>>={
 shelf:'#537f87','deep-ocean':'#2b4e69',shallows:'#719d9b',reef:'#65948e','coastal-sand':'#c1b28e',delta:'#78938b',
 lowland:'#a2a47a',highland:'#9e8e70',mountains:'#85837b',plateau:'#967d60',
 tropical:'#8e9970',temperate:'#8a9b72',arid:'#b4a077',cold:'#9da7a2',polar:'#dce1e1',
 forest:'#405a3b',rainforest:'#2f5139',grassland:'#839361',savanna:'#b0a16b',desert:'#c49b6a','red-desert':'#a26c50',tundra:'#a2a593',volcanic:'#51483f',wetland:'#627d65','custom-biome':'#9c8c73',
 corruption:'#625952',enchanted:'#60764e',crystals:'#9b9a92',rift:'#806654',floating:'#a2a198','custom-phenomenon':'#81766d','magical-sea':'#476b80','eternal-storm':'#74858a',
};
export const satelliteTerrainSwatch=(type:WorldMaskType)=>terrain[type]??worldMaskType(type)![3];
