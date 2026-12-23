// 공기: 땅에 낮게 깔리는 높이 안개.
// three.js 기본 안개(거리만 보는 FogExp2)를 바꿔서, 높이가 낮을수록 짙고 곳곳이 얼룩진 안개를 만든다.
// 모든 기본 재질에 자동으로 들어가고, 화면 한 점마다 계산 몇 번이라 높음/낮음 모두 켠다.
// scene.fog.density는 지금처럼 게임이 조절한다(그믐 안개 사보타지 등). 땅안개는 그 위에 더해진다.
import * as THREE from 'three';

const C = THREE.ShaderChunk;

C.fog_pars_vertex = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;

// 시점 공간 위치에서 월드 위치를 되돌린다(viewMatrix의 회전은 직교라 전치가 역행렬)
C.fog_vertex = `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = cameraPosition + ( mvPosition.xyz * mat3( viewMatrix ) );
#endif`;

C.fog_pars_fragment = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  float gmgHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
  float gmgNoise( vec2 p ) {
    vec2 i = floor( p ), f = fract( p );
    f = f * f * ( 3.0 - 2.0 * f );
    return mix( mix( gmgHash( i ), gmgHash( i + vec2( 1.0, 0.0 ) ), f.x ),
                mix( gmgHash( i + vec2( 0.0, 1.0 ) ), gmgHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
  }
#endif`;

// 땅안개: 밀도 = MIST * exp(-높이 / FALL). 카메라에서 그 점까지 광선을 따라 적분한 값(닫힌 꼴)을 쓴다.
C.fog_fragment = `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    float gmgDist = min( length( vFogWorld - cameraPosition ), 90.0 );
    float gmgH0 = max( cameraPosition.y, 0.0 ), gmgH1 = max( vFogWorld.y, -0.5 );
    float gmgDy = gmgH1 - gmgH0;
    const float FALL = 1.15;
    float gmgInt = abs( gmgDy ) > 0.01 ? FALL * ( exp( -gmgH0 / FALL ) - exp( -gmgH1 / FALL ) ) / gmgDy : exp( -gmgH0 / FALL );
    // 바람에 쓸린 듯 얼룩진 안개(두 겹 잡음, 시간 없이 공간만)
    vec2 gmgP = vFogWorld.xz;
    float gmgN = gmgNoise( gmgP * 0.06 ) * 0.65 + gmgNoise( gmgP * 0.19 + 7.3 ) * 0.35;
    float gmgMist = 1.0 - exp( - ( 0.026 + fogDensity * 0.95 ) * gmgDist * gmgInt * ( 0.35 + 1.3 * gmgN ) );
    // 땅안개는 하늘색보다 조금 밝고 푸르게(빛을 머금은 물안개)
    vec3 gmgMistCol = fogColor * vec3( 1.12, 1.2, 1.38 ) + vec3( 0.004, 0.006, 0.010 );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, gmgMistCol, gmgMist * 0.85 );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

export const ATMOS = true;
