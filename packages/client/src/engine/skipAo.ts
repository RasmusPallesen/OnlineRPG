/**
 * Græs og løv skriver dette i billedets alfa: de svajer og er for tynde til ambient occlusion,
 * som ellers flimrer med dem. De hverken får eller giver skygge der. Tallet er over 1, fordi
 * løvets alfa også styrer kantudjævningen (alphaToCoverage), hvor alt over 1 er helt dækket.
 */
export const SKIP_AO_GLSL = "\nif (gl_FragColor.a > 0.99) gl_FragColor.a = 4.0;";
