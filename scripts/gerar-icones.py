# Gera public/fontes/icones360.woff2: cada emoji usado no 360 vira ícone de linha (COLR, cor do texto).
import re,sys,math
from svgpathtools import parse_path
from shapely.geometry import LineString,Point,Polygon
from shapely.ops import unary_union
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.colorLib.builder import buildCOLR,buildCPAL
def c(x,y,r): return f"M{x-r} {y}a{r} {r} 0 1 0 {2*r} 0a{r} {r} 0 1 0 {-2*r} 0"
def q(x,y,w,h): return f"M{x} {y}h{w}v{h}h{-w}z"
O=c(12,12,8.6)
I={
'play':"M8 5l10 7-10 7z",'playe':"M16 5L6 12l10 7z",
'caixaent':q(3.5,4.5,17,15)+"M3.500 13h4l1.400 2.400h6.200l1.400-2.400h4",
'ok':"M5 12.5l4.5 4.5L19 7.5",'okc':O+"M8.2 12.3l2.7 2.7 5-5.4",'x':"M6 6l12 12M18 6L6 18",'xc':O+"M9 9l6 6M15 9l-6 6",
'alerta':"M12 4l9 16H3zM12 10v4.2M12 17v.2",'proib':O+"M6 6l12 12",'regua':q(2.6,8.4,18.8,7.2)+"M7 8.4v3M11 8.4v4.2M15 8.4v3",
'amp':"M6.5 3.5h11M6.5 20.500h11M7.500 3.500c0 5 9 6.500 9 17M16.500 3.500c0 5-9 6.500-9 17",
'cal':q(3.8,5.2,16.4,15)+"M8 3.4v3.4M16 3.4v3.4M3.8 10h16.400",'mais':"M12 5.500v13M5.500 12h13",'menos':"M5.500 12h13",
'chave':"M14.500 6.200a4.400 4.400 0 0 1 5.600-.9l-3 3 .6 2 2 .6 3-3a4.400 4.400 0 0 1-6.200 5L8.600 20.800a2.300 2.300 0 0 1-3.300-3.300l7.900-7.900a4.400 4.400 0 0 1 1.300-3.400z",
'pin':"M12 21s6.600-6.100 6.600-10.400a6.600 6.600 0 1 0-13.200 0C5.400 14.900 12 21 12 21z"+c(12,10.4,2.3),'busca':c(11,11,6.5)+"M15.800 15.800L20 20",
'chat':"M4 5h16v11H9.500L5 20v-4H4z",'din':q(2.6,5.8,18.8,12.4)+c(12,12,2.8)+"M6.200 12h.2M17.600 12h.2",'foto':"M3 6.800h4.200l1.400-2.400h6.800l1.400 2.400H21v12H3z"+c(12,12.400,3.200),
'doc':"M6 3h8l4 4v14H6zM14 3v4h4",'lista':q(5,4.6,14,15.8)+"M9.200 4.600V3.200h5.600v1.400M8.800 10h6.400M8.800 14.500h6.400",'recibo':"M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
'bussola':O+"M15.200 8.800l-1.900 4.500-4.500 1.900 1.900-4.500z",'envia':"M21 3L3 10.500l7 3 3 7.500zM10 13.500L21 3",'cadeado':q(5,10.500,14,10)+"M8 10.500V7.500a4 4 0 0 1 8 0v3",'aberto':q(5,10.500,14,10)+"M8 10.500V7.500a4 4 0 0 1 7.600-1.700",
'fone':"M5 4h4l1.600 4.500-2.300 1.600a12 12 0 0 0 5.600 5.600l1.600-2.300L20 15v4a1.800 1.800 0 0 1-2 1.800A16 16 0 0 1 3.200 6 1.800 1.800 0 0 1 5 4z",
'loja':"M4 10v10h16V10M3 10l1.600-5.800h14.800L21 10a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0M9.500 20v-5h5v5",'baixa':"M12 4v11M7.500 11l4.500 4.500L16.500 11M4.600 19.600h14.800",'sobe':"M12 15.500V4.500M7.500 9L12 4.500 16.500 9M4.600 19.600h14.800",
'caixa':"M12 3l8.500 4.500v9L12 21l-8.500-4.500v-9zM3.500 7.500L12 12l8.500-4.500M12 12v9",'lapis':"M4 20l4.500-1 10-10a2.100 2.100 0 0 0-3-3l-10 10zM13.500 7.500l3 3",
'pessoa':c(12,8,3.800)+"M4.500 20a7.500 7.500 0 0 1 15 0",'equipe':c(9,8.4,3.2)+"M3.200 19.600a5.800 5.800 0 0 1 11.600 0M16 5.800a3.200 3.200 0 0 1 0 6M17.800 19.600a6 6 0 0 0-2-4.200",
'relogio':O+"M12 7.200V12l3.200 2",'troca':"M4 10a8 8 0 0 1 14-3.500L20 8.500M20 4v4.500h-4.500M20 14a8 8 0 0 1-14 3.500L4 15.500M4 20v-4.500h4.500",
'sirene':"M6 18v-5a6 6 0 0 1 12 0v5M4 20.500h16M12 3V1.800M4.500 6L3.600 5.200M19.500 6l.9-.8",'mega':"M3.500 10v4l11 4V6zM17.500 9a4 4 0 0 1 0 6M6.500 15l1.500 5",
'volta':"M9 14l-5-5 5-5M4 9h10a6 6 0 0 1 0 12h-3",'vai':"M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",'clipe':"M19 11.500l-7.500 7.500a4.800 4.800 0 0 1-6.800-6.800L12.500 4.400a3.200 3.200 0 0 1 4.500 4.500l-7.700 7.700a1.600 1.600 0 0 1-2.300-2.300l7-7",
'graf':"M3.600 20.400h16.800M7 17.400v-5.200M12 17.400V6.600M17 17.400v-7.600",'sobeg':"M3.500 17.500l6-6 4 4 7-8M15.500 7.500h5v5",'frete':q(2.4,6.6,11.4,9.4)+"M13.800 9.600h3.600l3.400 3.200V16h-7"+c(7,18,1.8)+c(17.2,18,1.8),
'praia':"M3 20.500h18M12 20.500V7M4 11a8 8 0 0 1 16 0z",'sofa':"M5 11V7.500a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2V11M3 12.500a2 2 0 0 1 4 0V15h10v-2.500a2 2 0 0 1 4 0V18H3zM5.500 18v2M18.500 18v2",
'cel':"M7 2.800h10v18.400H7zM11 18.200h2",'elo':"M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1",
'etiq':"M3 12V4h8l10 10-8 8zM7.500 8.500v.1",'img':q(3.5,5,17,14)+c(8.6,9.8,1.4)+"M3.500 17l5-5 4 4 3-3 5 5",'lixo':"M4.500 7h15M9 7V4.500h6V7M6.500 7l1 13.500h9l1-13.500M10 11v5.500M14 11v5.500",
'casa':"M3.500 11.500L12 4l8.500 7.500M6 9.500V20h12V9.500M10 20v-5.500h4V20",'entra':"M4 13v6.500h16V13M12 3.500v11M8 10.500l4 4 4-4",'sai':"M4 13v6.500h16V13M12 14.500v-11M8 7.500l4-4 4 4",
'imp':"M7 8.500V3.500h10v5M7 17H4V8.500h16V17h-3M7 14h10v6.500H7z",'assina':"M3.500 20.500h17M5 16.500l1-4L15.500 3l3 3L9 15.500z",'mala':q(3.5,7.5,17,12.500)+"M9 7.500V4.500h6v3M3.500 13h17",
'ajuste':"M4.400 7.200h15.200M4.400 12h15.200M4.400 16.800h15.200"+c(9.2,7.2,1.9)+c(15,12,1.9)+c(8.2,16.8,1.9),'madeira':q(3.5,7,17,10)+"M3.500 12h17M9 7v5M15 12v5",'caixaok':q(4,4,16,16)+"M8 12.300l2.700 2.700 5.300-6",'caixav':q(4,4,16,16),
'joia':"M7.500 11L11 3.500a2.200 2.200 0 0 1 2.200 2.500l-.5 4h6a1.800 1.800 0 0 1 1.800 2.200l-1.300 6.300a2 2 0 0 1-2 1.600H7.500zM3.500 11h4v9h-4z",'estrela':"M12 4l2.500 5.100 5.600.8-4.100 4 1 5.600-5-2.700-5 2.700 1-5.600-4.100-4 5.600-.8z",
'menu':"M4 7h16M4 12h16M4 17h16",'mao':"M8 12.500V5.500a1.500 1.500 0 0 1 3 0V11M11 11V4a1.500 1.500 0 0 1 3 0v7M14 11V5.500a1.500 1.500 0 0 1 3 0V14c0 4-2 7-6 7-3 0-4.500-1.500-6-4l-2-3a1.500 1.500 0 0 1 2.400-1.800L8 14",
'porta':"M6 20.500V3.500h12v17M3.500 20.500h17M14.500 12v.2",'aperto':"M3 8l4-2 5 2 5-2 4 2v7l-3 1-5 4-2-.5-5-4-3-.5zM12 8l-3 3.500 2 1.500 3-2 4 4",'peca':"M4 9h4a2.200 2.200 0 1 1 4.400 0H16v3.600a2.200 2.200 0 1 1 0 4.400V20.500H4z",
'excl':"M12 4.500v10M12 18.700v.2",'int':"M8.500 9a3.500 3.500 0 1 1 5 3.200c-1 .6-1.500 1.200-1.500 2.300M12 18.500v.2",'disco':"M4 4h12l4 4v12H4zM8 4v5h7V4M7.500 20v-6.500h9V20",'tacha':"M9 3.500h6l-1 6 3.500 3.500v1.500H6.500V13L10 9.500zM12 14.500V21",
'claq':q(3.5,9,17,11.500)+"M3.500 9l1-4.500 15.500-1L20.500 9M9 8.500l-2-4M15 8.500l-2-4.500",'cubo':"M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9",'pausa':"M8.500 5v14M15.500 5v14",
'gravata':c(12,7,3.4)+"M4.500 20.500a7.500 7.500 0 0 1 15 0M12 13.500l-1.500 3 1.500 4 1.500-4z",'mapa':"M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",'obra':"M4 8h16v6H4zM7 8v12M17 8v12M4 14l5-6M10 14l5-6M15 14l5-6",
'desp':c(12,13,7.2)+"M12 9v4l2.500 1.500M4 5l3-2M20 5l-3-2",'raio':"M13.400 3.200L5.600 13.400h5l-.9 7.400 8-10.400h-5z",'olho':"M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"+c(12,12,2.8),
'calc':q(5,3,14,18)+"M8.500 7h7M8.500 12h.2M12 12h.2M15.500 12h.2M8.500 16.500h.2M12 16.500h.2M15.500 16.500h.2",'celx':"M7 2.800h10v18.400H7zM4 4l16 16",'pasta':"M3.500 6h6l2 2.500h9V19h-17z",'arq':q(3.5,4,17,5)+"M5 9v11h14V9M10 13h4",'carr':"M3 4.500h3l2.500 11h10l2-8H7"+c(9.5,19,1.5)+c(17,19,1.5),
'cartao':q(2.8,5.5,18.4,13)+"M2.800 10h18.400M6.500 15h4",'bal':"M12 3.600v16.800M6.600 20.400h10.800M4.600 7.200h14.800M4.600 7.200L2.200 13h4.800zM19.400 7.200L17 13h4.800z",'sino':"M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15zM10 20.500h4",'teste':"M9 3h6M10 3v6l-5 9.500A1.700 1.700 0 0 0 6.500 21h11a1.700 1.700 0 0 0 1.500-2.500L14 9V3",
'capac':"M4 15a8 8 0 0 1 16 0M2.800 17.500h18.400M10 7.500V5h4v2.500",'alvo':O+c(12,12,4.2)+"M12 12v.1",'sol':c(12,12,4)+"M12 2.800v2M12 19.200v2M2.800 12h2M19.200 12h2M5.500 5.500l1.400 1.400M17.100 17.100l1.400 1.400M18.500 5.500l-1.400 1.400M6.900 17.100l-1.400 1.400",
'mistura':"M3 7h3.500l8 10H20M3 17h3.500l2.500-3M12.500 9.500L14.500 7H20M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500",'palma':"M7 13l4-7.500M10 14l4.500-8M13 15l4-6.500M6 13c-2 4 0 7.500 4 7.500s6-2 8-6M4 5l1.500 1.500M9 2.500l.5 2",'band':"M6 21V4M6 4.500h12l-3 4 3 4H6",
'pc':q(3,4.500,18,11.500)+"M9 20h6M12 16v4",'lr':"M4 12h16M8 8l-4 4 4 4M16 8l4 4-4 4",'robo':q(4.500,8,15,11)+"M12 8V4.500M9 13v.5M15 13v.5M9.500 16.300h5M2.500 12v3M21.500 12v3",'escudo':"M12 3l7.500 3v5.500c0 4.500-3 8-7.500 9.500-4.500-1.500-7.500-5-7.500-9.500V6z",
'fab':"M3.500 20.500V10l5 3.500V10l5 3.500V10l3 2V4h4v16.500zM8 17h.2M12 17h.2M16 17h.2",'novo':O+"M12 7.500v9M7.500 12h9",'anda':c(13,4.500,1.700)+"M12.500 9l-3 4.500 3.500 3-1 4.500M9.500 13.500L7 20.500M12.500 9l3 3.500 3 .5M12.500 9L8.500 10l-1 3",
'livros':"M5 4h4v16H5zM9 4h4v16H9zM14 5l4-1 3.500 15.500-4 1z",'contato':q(4.2,3.6,15.6,16.8)+c(12,10,2.300)+"M8.400 16.600a3.800 3.800 0 0 1 7.200 0M2.600 8h2.400M2.600 12h2.400M2.600 16h2.400",'carro':"M4 16.500v-4l2-5.500h12l2 5.500v4zM4 12.500h16M6.500 16.500v2.500M17.500 16.500v2.500M7.500 14.500h.2M16.300 14.500h.2",
'diag':"M14 4.500h5.500V10M10 19.500H4.500V14M19.500 4.500l-6 6M4.500 19.500l6-6",'cam':q(3,6.500,12,11)+"M15 11l6-3.500v9L15 13",'festa':"M4 20l4-11 7 7zM14 4v2.500M19 5l-2 2M17.500 10.500H20",'ideia':"M9 17.500h6M10 20.500h4M8.500 14.500a6 6 0 1 1 7 0c-.6.600-.5 1.500-.5 3H9c0-1.500.1-2.400-.5-3z",
'riso':O+"M8.500 14.500a4.500 4.500 0 0 0 7 0M9 9.500v.2M15 9.500v.2",'lanterna':"M8 3h8v3l-2 3v12h-4V9L8 6z",'fogo':"M12 3c1 4 5.500 5.500 5.500 11a5.500 5.500 0 0 1-11 0c0-2.500 1.500-3.500 2-5.500 1.500.8 2 2 2 3 1.500-2 2-5 1.500-8.500z",'ima':"M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4",
'ticket':"M3 7h18v3.500a1.500 1.500 0 0 0 0 3V17H3v-3.500a1.500 1.500 0 0 0 0-3zM14 7v2M14 11v2M14 15v2",'mic':"M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM6 11.500a6 6 0 0 0 12 0M12 17.500v3.500",'capelo':"M2 9l10-5 10 5-10 5zM6 11.500V16c0 1.500 3 3 6 3s6-1.500 6-3v-4.500",'chv':c(8,15.500,4)+"M11 12.500L20 3.500M16.500 7l3 3",
'predio':q(5,3.500,14,17)+"M9 8h.2M14.800 8h.2M9 12h.2M14.800 12h.2M10 20.500V16h4v4.500",'boia':O+c(12,12,3.6)+"M5.900 5.900l3.600 3.600M14.500 14.500l3.600 3.600M18.100 5.900l-3.600 3.600M9.500 14.500l-3.600 3.600",'carta':q(3,5.500,18,13)+"M3 6.500l9 7 9-7",'cracha':q(4,6,16,14)+"M10 6V3.500h4V6"+c(9,12,1.8)+"M14 11h3M14 14.500h3M6.500 17a2.600 2.600 0 0 1 5 0",
'hosp':q(4.5,4,15,16.5)+"M12 8v6M9 11h6",'panela':"M4 10h13v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3zM17 12h4.500M7 6.500V5M10.500 6.500V5M14 6.500V5",'cesto':"M3.500 10h17l-2 10h-13zM8 10l3-6M16 10l-3-6",'banho':"M5 20V7a3 3 0 0 1 6 0M8 10h6M9 13.500v.2M12 13.500v.2M9 17v.2M12 17v.2M15 13.500v.2",'cama':"M3 19V6M3 15h18v4M21 15v-2a3 3 0 0 0-3-3h-7v5"+c(7,11.500,1.800),
'som':"M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11",'mudo':"M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5",'fones':"M4.500 14v-2a7.500 7.500 0 0 1 15 0v2"+q(3,13.500,3.800,6)+q(17.2,13.500,3.800,6),'lua':"M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z",
'sat':"M13 7l4 4-5 5-4-4zM4.500 8.500l4-4 3 3-4 4zM12.500 16.500l4-4 3 3-4 4zM5 15a4.500 4.500 0 0 0 4.500 4.500",'peao':c(12,6.500,2.800)+"M10 9.500l-2.500 8h9l-2.500-8M6 20.500h12",'antena':"M12 12v8.500M7.800 7.800a6 6 0 0 0 0 8.400M16.200 7.800a6 6 0 0 1 0 8.400M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"+c(12,12,1.2),
'brilho':"M11 4l1.800 5.200L18 11l-5.200 1.800L11 18l-1.800-5.200L4 11l5.200-1.800zM18.500 15.500v5M16 18h5",'farol':q(8,3,8,18)+c(12,7.500,1.3)+c(12,12,1.3)+c(12,16.500,1.3),'muro':q(3,5,18,14)+"M3 9.700h18M3 14.300h18M10 5v4.700M15 9.700v4.600M9 14.300V19",
'gema':"M6 4h12l3.500 5.500L12 20.500 2.500 9.500zM2.500 9.500h19",'joiab':"M12 3v18M16 7c-.8-1.500-7.500-2-7.500 1.500S16 11 16 15s-7.500 3.500-8.500 1.500",'gelo':"M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9",'grade':q(4,4,16,16)+"M4 12h16M12 4v16",
}
VERDE,VERM,AMB,AZUL,ROXO="#00864E","#C9453B","#C77A00","#2F86CC","#7B35B8"
D=lambda cor:('disco',cor)
M={ '▶':'play','◀':'playe','🏗':'fab','◆':'caixaent','◎':'mega','▣':'graf','✚':'novo','✓':'ok','✔':'ok','✕':'x','✖':'x','✗':'x','☰':'menu','⬇':'baixa','⬆':'sobe','↩':'volta','↪':'vai','↻':'troca','↺':'troca','☑':'caixaok','☐':'caixav','⏸':'pausa','⚑':'band','＋':'mais','✅':('okc',VERDE),'❌':('xc',VERM),'⚠':('alerta',AMB),'📐':'regua','📏':'regua','⏳':'amp','📅':'cal','📆':'cal','🗓':'cal','🔧':'chave','🛠':'chave','🧰':'mala','💼':'mala','📍':'pin','🔎':'busca','🔍':'busca','💬':'chat','💰':'din','💵':'din','💸':'din','💲':'joiab','📷':'foto','📄':'doc','📋':'lista','🧾':'recibo','🧭':'bussola','📨':'envia','📩':'entra','🔒':'cadeado','🔓':'aberto','📞':'fone','☎':'fone','🏬':'loja','📦':'caixa','📝':'lapis','✏':'lapis','👤':'pessoa','🙋':'mao','🧑':'pessoa','👩':'pessoa','👥':'equipe','🚫':('proib',VERM),'⛔':('proib',VERM),'⏱':'relogio','⏰':'desp','🕘':'relogio','🕐':'relogio','🕒':'relogio','🕗':'relogio','🔁':'troca','🔄':'troca','♻':'troca','🚨':('sirene',VERM),'📣':'mega','📎':'clipe','➕':'mais','➖':'menos','📊':'graf','📈':'sobeg','🚚':'frete','🏖':'praia','🌴':'praia','🛋':'sofa','📲':'cel','📱':'cel','📵':'celx','🔗':'elo','🏷':'etiq','🖼':'img','🗑':'lixo','🏠':'casa','🏘':'casa','📥':'entra','📤':'sai','🖨':'imp','✍':'assina','🟢':D(VERDE),'🔵':D(AZUL),'🟣':D(ROXO),'🔴':D(VERM),'🟡':D('#F0AE2B'),'🟦':('quad',AZUL),'🟩':('quad',VERDE),'⚙':'ajuste','🪵':'madeira','👍':'joia','⭐':('estrelac','#F0AE2B'),'🚪':'porta','🤝':'aperto','🧩':'peca','❗':('excl',VERM),'❓':'int','💾':'disco','📌':'tacha','🎬':'claq','🧊':'cubo','👔':'gravata','🗺':'mapa','🚧':'obra','⚡':'raio','👁':'olho','👀':'olho','🙈':'olho','🧮':'calc','🗂':'arq','📂':'pasta','📁':'pasta','🛒':'carr','💳':'cartao','🪪':'cracha','⚖':'bal','🔔':'sino','🧪':'teste','👷':'capac','☀':'sol','✋':'mao','👋':'mao','🧱':'muro','🔀':'mistura','👏':'palma','🏁':'band','🎌':'band','💻':'pc','🖥':'pc','🤖':'robo','🛡':'escudo','🏭':'fab','🎯':'alvo','🆕':'novo','🚶':'anda','📚':'livros','📇':'contato','🚗':'carro','🎥':'cam','🎉':'festa','💡':'ideia','✈':'envia','😊':'riso','🔦':'lanterna','🔥':'fogo','🧲':'ima','🎟':'ticket','🎫':'ticket','🎤':'mic','🎓':'capelo','🔑':'chv','🏙':'predio','🏢':'predio','🛟':'boia','✉':'carta','🏥':'hosp','🍳':'panela','🧺':'cesto','🚿':'banho','🛏':'cama','🔊':'som','🔇':'mudo','🎧':'fones','🌙':'lua','🛰':'sat','📡':'antena','✨':'brilho','🚦':'farol','♟':'peao','💎':'gema','🔺':('trisobe',VERM),'🔻':('tridesce',VERM)}
from shapely.geometry.polygon import orient
UPM=1000;S=UPM/24*0.98;W=1.9
def linhas(d):
    out=[]
    for sub in parse_path(d).continuous_subpaths():
        pts=[]
        for seg in sub:
            n=1 if type(seg).__name__=='Line' else 14
            if not pts: pts.append(seg.point(0))
            pts+= [seg.point((i+1)/n) for i in range(n)]
        out.append([(p.real,p.imag) for p in pts])
    return out
def forma(nome):
    if nome=='disco_': pass
    if nome=='quad': return Polygon([(5,5),(19,5),(19,19),(5,19)]).buffer(1.5)
    if nome=='trisobe': return Polygon([(12,6),(19,18),(5,18)]).buffer(.8)
    if nome=='tridesce': return Polygon([(12,18),(19,6),(5,6)]).buffer(.8)
    if nome=='estrelac': return Polygon(linhas(I['estrela'])[0]).buffer(.9)
    gs=[]
    for p in linhas(I[nome]):
        p=[a for i,a in enumerate(p) if i==0 or math.dist(a,p[i-1])>1e-6]
        gs.append(Point(p[0]).buffer(W/2*1.15) if len(p)<2 else LineString(p).buffer(W/2,quad_segs=6))
    return unary_union(gs)
def glifo(g):
    pen=TTGlyphPen(None);g=g.simplify(.02)
    for pol in (g.geoms if hasattr(g,'geoms') else [g]):
        pol=orient(pol,-1) # y invertido
        for r in [pol.exterior,*pol.interiors]:
            P=[(round(x*S+10),round((24-y)*S-130)) for x,y in list(r.coords)[:-1]]
            pen.moveTo(P[0]);[pen.lineTo(a) for a in P[1:]];pen.closePath()
    return pen.glyph()
glyphs={'.notdef':TTGlyphPen(None).glyph(),'vs16':TTGlyphPen(None).glyph()};cmap={0xFE0F:'vs16',0xFE0E:'vs16'};cores=[];colr={};adv={'.notdef':500,'vs16':0}
def cor(h):
    t=tuple(int(h[i:i+2],16)/255 for i in(1,3,5))+(1.0,)
    if t not in cores: cores.append(t)
    return cores.index(t)
for e,v in M.items():
    nome,co=(v,None) if isinstance(v,str) else v
    if nome=='disco' and co: g=Point(12,12).buffer(6.5,quad_segs=10)
    else: g=forma(nome)
    b=f'b{ord(e):x}';u=f'u{ord(e):x}'
    glyphs[b]=glifo(g);glyphs[u]=glifo(g);adv[b]=adv[u]=1000
    cmap[ord(e)]=u;colr[u]=[(b,0xFFFF if co is None else cor(co))]
fb=FontBuilder(UPM,isTTF=True);ordem=list(glyphs)
fb.setupGlyphOrder(ordem);fb.setupCharacterMap(cmap);fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics({g:(adv[g],0) for g in ordem})
fb.setupHorizontalHeader(ascent=850,descent=-150);fb.setupNameTable({'familyName':'Icones360','styleName':'Regular'})
fb.setupOS2(sTypoAscender=850,sTypoDescender=-150,usWinAscent=900,usWinDescent=200);fb.setupPost()
fb.font['COLR']=buildCOLR(colr,version=0);fb.font['CPAL']=buildCPAL([cores,[(1.0,1.0,1.0,1.0)]*len(cores)])
fb.font.flavor='woff2';fb.save(sys.argv[1])
open('usados.txt','w').write(''.join(M))
print(len(M),'ícones')
