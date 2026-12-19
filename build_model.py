"""Generate new, named Forma solids from the drawing and item catalog."""
import json
import math
import os
import re
import struct
from pathlib import Path
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "assets"
items = json.loads((ASSETS / "items.json").read_text())
script = ['units("mm")']
doors = []
item_specs = {}
height = 2.68
palette = {
    "plaster": (.88,.85,.79), "cream": (.87,.84,.74), "oak": (.58,.32,.13),
    "tile": (.61,.60,.54), "slate": (.27,.28,.27), "carpet": (.29,.30,.29),
    "glass": (.36,.61,.72), "steel": (.44,.46,.47), "black": (.09,.09,.08),
    "white": (.92,.91,.86), "walnut": (.30,.17,.10), "cognac": (.66,.31,.16),
    "velvet": (.34,.33,.23), "velvet_trim": (.32,.31,.215), "linen": (.84,.80,.69), "rust": (.60,.29,.19),
    "stone": (.70,.69,.62), "grass": (.37,.46,.31), "leaf": (.25,.37,.21),
    "burgundy": (.46,.121,.092), "chrome": (.74,.75,.77), "reflector": (.95,.85,.66),
    "bulb": (1,.83,.54), "clear_diffuser": (.93,.94,.94), "brown_glass": (.62,.48,.34), "saddle_leather": (.27,.187,.134),
    "brushed_stainless": (.69,.70,.70),
    "bath_green_tile": (.14,.33,.23), "bath_mosaic": (.16,.35,.24),
    "amber_glass": (.69,.33,.13),
    "bauhaus_paper": (.91,.88,.81),
    "oxblood_tile": (.44,.111,.092),
    "asphalt": (.30,.31,.29), "bronze": (.53,.38,.17), "dark_bronze": (.255,.171,.112), "bath": (.41,.52,.45),
    "espresso": (.29,.20,.15), "screen": (.085,.10,.11), "officefabric": (.20,.20,.18), "rug_binding": (.48,.23,.15),
}
def mm(value):
    return f"{value * 1000:.5f}"

def part(name, expr, center, finish):
    rgb = palette[finish]
    script.append(f'{name} = {expr} | move({",".join(map(mm,center))}) | mat("{finish}", color={rgb}, roughness=0.75)')

def box(name, x, y, z, w, d, h, finish="plaster", bevel=0):
    assert min(w,d,h) > 0, name
    shape = f'box({mm(w)},{mm(d)},{mm(h)})'
    if bevel:
        shape += f' | bevel("all",{mm(bevel)},segs=2)'
    part(name,shape,(x+w/2,y+d/2,z+h/2),finish)

def cylinder(name,x,y,z,r,h,finish,top=None):
    if top is None:
        expr = f'cyl({mm(r)},{mm(h)},segs=40)'
    else:
        expr = f'cone({mm(r)},{mm(.12)},{mm(h)},segs=32)'
    part(name, expr, (x,y,z+h/2), finish)

def tubular(name,points,origin,radius,finish='chrome'):
    coords=','.join(f"({mm(a)},{mm(b)},{mm(c)})" for a,b,c in points)
    part(name,f'tube([{coords}],r={mm(radius)}) | smooth(angle=45)',origin,finish)

def soft_form(name, center, width, depth, length, rings, *, shape=3.0, rotation=(), finish="velvet", seam=False):
    """Build a smooth upholstered volume from measured cross sections."""
    profiles = []
    seam_path = None
    for fraction, expansion, shift in rings:
        points = []
        outline = []
        for i in range(64):
            angle = i * math.tau / 64
            x, y = math.cos(angle), math.sin(angle)
            px = math.copysign(abs(x) ** (2 / shape), x) * width * expansion / 2
            py = math.copysign(abs(y) ** (2 / shape), y) * depth * expansion / 2 + shift
            points.append(f"({mm(px)},{mm(py)})")
            if seam and fraction==.85:
                outline.append(f"({mm(px)},{mm(py)},{mm(length*fraction)})")
        profiles.append(f"({mm(length*fraction)},[{','.join(points)}])")
        if outline:
            seam_path=','.join(outline)
    transform = ''.join(f" | rot({rx},{ry},{rz})" for rx,ry,rz in rotation)
    part(name, f"loft([{','.join(profiles)}])"+transform+" | smooth(angle=57)", center, finish)
    if seam_path:
        section='(1.45,0),(1.025,1.025),(0,1.45),(-1.025,1.025),(-1.45,0),(-1.025,-1.025),(0,-1.45),(1.025,-1.025)'
        part(name+'_welt',f"sweep([{section}],[{seam_path}],closed=true)"+transform+" | smooth(angle=60)",center,'velvet_trim')

def stainless_worktop(prefix,x,y,width,depth):
    """Model the brushed counter and recessed sink as one watertight solid."""
    counter_z=.8975
    sink_x=width-.46
    sink_y=.32
    stove_x=width-1.42 if width>3 else (.385 if width<1.8 else .68)
    stove_width=.58
    assert stove_x+stove_width/2<sink_x-.25
    def rounded_profile(w,d,r):
        points=[]
        for cx,cy,start in ((w/2-r,d/2-r,0),(-w/2+r,d/2-r,90),
                            (-w/2+r,-d/2+r,180),(w/2-r,-d/2+r,270)):
            for sample in range(7):
                angle=math.radians(start+sample*15)
                points.append(f"({mm(cx+r*math.cos(angle))},{mm(cy+r*math.sin(angle))})")
        return ','.join(points)
    def bowl_shape(rings):
        profiles=','.join(f"({mm(level)},[{rounded_profile(w,d,r)}])" for level,w,d,r in rings)
        return f"loft([{profiles}]) | move({mm(sink_x-width/2)},{mm(sink_y-depth/2)},0)"
    outer=bowl_shape([(-.172,.38,.31,.043),(-.157,.421,.346,.047),(-.014,.463,.394,.052)])
    inner=bowl_shape([(-.158,.360,.289,.039),(-.151,.391,.321,.044),
                      (.010,.425,.356,.049),(.0225,.448,.379,.052),(.048,.448,.379,.052)])
    expr=f'box({mm(width)},{mm(depth)},45) | add({outer}) | cut({inner})'
    part(prefix+'seamless_sink_counter',expr,(x+width/2,y+depth/2,counter_z),'brushed_stainless')
    # The sink shell projects into the sink cabinet, which has clearance around it.
    cabinet_w=width-.05
    center_x=width/2
    clearance=f'box(490,418,290) | move({mm(sink_x-center_x)},{mm(sink_y-depth/2)},410)'
    oven_cut=f'box(580,510,640) | move({mm(stove_x-center_x)},{mm(depth/2-.23)},-7.5)'
    part(prefix+'sink_cabinet',f'box({mm(cabinet_w)},{mm(depth-.036)},875) | cut({clearance}) | cut({oven_cut})',
         (x+center_x,y+depth/2,.4375),'walnut')
    sides=[(.027,stove_x-stove_width/2-.005),(stove_x+stove_width/2+.006,width-.027)]
    for j,(left,right) in enumerate(sides):
        divisions=2 if right-left>.78 else 1
        panel_width=(right-left)/divisions
        for k in range(divisions):
            box(prefix+f'door_{j}_{k}',x+left+k*panel_width+.005,y+depth-.022,.11,
                panel_width-.010,.019,.75,'walnut')
    gas_range(prefix,x+stove_x,y,depth)
    cylinder(prefix+'drain',x+sink_x,y+sink_y,.741,.026,.004,'brushed_stainless')
    tap_y=y+.082
    tap_x=x+sink_x
    cylinder(prefix+'tap_base',tap_x,tap_y,.92,.025,.013,'brushed_stainless')
    arch=[(tap_x,tap_y,.93),(tap_x,tap_y,1.10)]
    for i in range(1,13):
        angle=math.pi*(1-i/12)
        arch.append((tap_x,tap_y+.068+.068*math.cos(angle),1.10+.068*math.sin(angle)))
    arch.append((tap_x,tap_y+.136,1.068))
    tubular(prefix+'tap',arch,(0,0,0),.0105,'brushed_stainless')
    tubular(prefix+'tap_handle',[(tap_x+.022,tap_y,.969),(tap_x+.061,tap_y,.969),
                                 (tap_x+.068,tap_y,.994)],(0,0,0),.006,'brushed_stainless')


def gas_range(prefix,cx,y,depth):
    """Four-burner gas cooktop and a matching built-under oven."""
    cy=y+.314
    front=y+depth
    box(prefix+'hob',cx-.296,cy-.251,.92,.592,.502,.010,'brushed_stainless',.002)
    for i,(dx,dy,r) in enumerate(((-.135,-.11,.050),(.135,-.11,.039),
                                  (-.135,.119,.060),(.135,.119,.043))):
        px,py=cx+dx,cy+dy
        cylinder(prefix+f'burner_{i}',px,py,.928,r,.017,'steel')
        cylinder(prefix+f'burner_cap_{i}',px,py,.944,r*.78,.006,'black')
        # A low cast-iron support frame around each burner.
        for j,side in enumerate((-1,1)):
            box(prefix+f'grate_side_{i}_{j}',px+side*.095-.006,py-.077,.932,.012,.154,.018,'black',.002)
            for k,offset in enumerate((-.051,.051)):
                start=px-.095 if side<0 else px+.046
                box(prefix+f'grate_finger_{i}_{j}_{k}',start,py+offset-.006,.932,.049,.012,.018,'black',.002)
    box(prefix+'oven_case',cx-.283,front-.085,.126,.566,.074,.610,'black',.004)
    box(prefix+'oven_fascia',cx-.283,front-.028,.643,.566,.021,.085,'brushed_stainless',.004)
    box(prefix+'oven_door',cx-.277,front-.026,.145,.554,.018,.491,'black',.006)
    box(prefix+'oven_window',cx-.223,front-.008,.224,.446,.004,.310,'screen',.001)
    for i,dx in enumerate((-.207,-.125,-.043,.043,.125,.207)):
        part(prefix+f'oven_control_{i}','cyl(14,15,segs=24) | rot(-90,0,0)',
             (cx+dx,front-.015,.685),'black')
    tubular(prefix+'oven_handle',[(cx-.221,front-.018,.595),(cx-.221,front-.006,.595),
            (cx-.205,front-.005,.595),(cx+.205,front-.005,.595),(cx+.221,front-.006,.595),
            (cx+.221,front-.018,.595)],(0,0,0),.005,'brushed_stainless')


# Profile samples taper the caps while preserving fuller, curved sidewalls.
PLUSH = [(0,.79,0),(.04,.90,0),(.13,.974,0),(.29,1,0),(.65,1,0),
         (.85,.972,0),(.95,.910,0),(1,.79,0)]
ARM = [(0,.62,0),(.025,.82,0),(.065,.95,0),(.15,1,0),(.80,1,0),
       (.93,.95,0),(.98,.80,0),(1,.62,0)]


def wall(name, axis, start, end, side, thick, openings=(), *, hinge_at_end=()):
    """Split at opening edges so jambs, sills, and lintels are solids."""
    def segment(tag,a,b,bottom,top):
        if b-a < .001 or top-bottom < .001:
            return
        if axis == "x":
            box(f'{name}_{tag}',a,side,bottom,b-a,thick,top-bottom)
        else:
            box(f'{name}_{tag}',side,a,bottom,thick,b-a,top-bottom)
    cursor = start
    for i,(a,b,low,high,kind) in enumerate(openings):
        assert cursor <= a < b <= end, name
        segment(f"pier{i}",cursor,a,0,height)
        segment(f"sill{i}",a,b,0,low)
        segment(f"head{i}",a,b,high,height)
        if low==0 and kind!='glazed' and not name.startswith('existing_'):
            finish='stone' if kind in ('entry','glazed') else 'oak'
            if axis=='x':
                box(f'floor_threshold_{name}_{i}',a,side,-.037,b-a,thick,.037,finish)
            else:
                box(f'floor_threshold_{name}_{i}',side,a,-.037,thick,b-a,.037,finish)
        mid = side+thick/2
        def trim(tag,p,z,w,h,finish="cream"):
            args = (p,mid-.036,w,.072) if axis == 'x' else (mid-.036,p,.072,w)
            box(f'{name}_{tag}{i}',args[0],args[1],z,args[2],args[3],h,finish)
        trim('jamb_a',a,low,.032,high-low)
        trim('jamb_b',b-.032,low,.032,high-low)
        trim('header',a,high-.036,b-a,.036)
        if kind in ('window','glazed'):
            trim('bottom',a,low,b-a,.038)
        if kind == 'window':
            panes = 3 if b-a > 1.8 else (2 if b-a > 1.5 else 1)
            for pane in range(1,panes):
                trim(f'mullion{pane}_',a+(b-a)*pane/panes-.024,low,.048,high-low)
            trim('glass',a+.032,low+.036,b-a-.064,high-low-.072,'glass')
            trim('blind',a,high,b-a,.115)
        if kind in ('door','glazed','entry'):
            tag = f"door_{name}_{i}"
            leaf_w = b-a-.073
            box(tag,0,-.021,.014,leaf_w,.042,high-.058,'glass' if kind=='glazed' else 'cream')
            if kind=='glazed':
                for label,x,z,w,h in (
                    ('left',0,.014,.057,high-.058),('right',leaf_w-.057,.014,.057,high-.058),
                    ('top',0,high-.101,leaf_w,.057),('bottom',0,.014,leaf_w,.075),
                    ('rail',0,.85,leaf_w,.055)):
                    box(f'{tag}__{label}',x,-.026,z,w,.052,h,'white')
            box(f'{tag}__handle',leaf_w-.13,-.053,1,.10,.032,.024,'bronze' if kind=='entry' else 'steel')
            if kind=='entry':
                box(f'{tag}__bar',.012,-.052,1.52,leaf_w-.024,.031,.067,'walnut')
            right_hinge=i in hinge_at_end
            doors.append(dict(name=tag,axis=axis,a=b-.037 if right_hinge else a+.037,
                              side=mid,rightHinge=right_hinge))
        cursor=b
    segment("end",cursor,end,0,height)

# Drawing datum at master bedroom's inner left wall. x/y are plan axes, z is elevation.
wall("party_west","y",2.18,7.36,-.38,.38)
wall("bed_facade","x",-.38,6.58,7.36,.38,[(1.79,3.64,.84,2.24,"window"),(4.41,5.61,.84,2.24,"window")])
wall("terrace_return","y",6.50,7.74,6.48,.10)
wall("living_facade","x",6.58,12.89,6.50,.38,[(7.23,7.91,.64,2.22,"window"),(8.02,8.87,0,2.24,"glazed"),(8.94,10.38,.84,2.24,"window")])
wall("kitchen_facade","y",-.16,6.88,12.51,.38,[(.42,2.12,.96,2.36,"window")])
wall("south_party","x",6.10,12.51,-.16,.38)
wall("service_party","x",2.87,6.10,-.12,.12)
wall("bed_divider","y",4.32,7.36,4.05,.06)
wall("study_return","y",4.32,6.50,6.48,.99)
box("study_niche",6.20,6.20,0,.28,1.16,height)
# Door 14 is 85 cm wide, with its hinge-side jamb 92 cm from the room divider.
bedroom_door_end=4.05-.92
bedroom_door_start=bedroom_door_end-.85
bath_partition=2.07
assert abs(bedroom_door_start-(bath_partition+.06)-.15)<1e-8
wall("bed_hall","x",0,6.48,4.26,.06,[(bedroom_door_start,bedroom_door_end,0,1.96,"door"),
                                  (5.18,5.78,0,1.96,"door")],hinge_at_end=(0,))
wall("bath_side","y",2.56,4.26,bath_partition,.06,[(3.12,3.72,0,1.96,"door")])
box("bath_shaft",0,2.56,0,.16,.87,height)
wall("wardrobe_back","x",0,5.21,2.18,.38)
wall("vestibule_entry","y",1.05,2.18,2.87,.12,[(1.15,2,0,2.35,"entry")])
wall("coat_left","y",0,1.05,2.87,.12)
wall("service_doors","x",3.90,6.10,.99,.06,[(4.10,4.70,0,1.96,"door"),(5.23,5.83,0,1.96,"door")])
wall("wc_left","y",0,.99,3.90,.06)
wall("wc_divider","y",0,.99,4.96,.06)
wall("pantry_right","y",0,1.25,6.10,.42)
wall("living_hall","y",2.40,4.32,6.52,.95,[(3.12,3.97,0,1.96,"door")])
wall("dining_hall","y",.22,2.40,6.52,.95)
wall("existing_living","x",7.47,12.51,2.34,.06,[(7.49,9.59,0,2.50,"portal")])
wall("existing_kitchen","y",.22,2.34,10.20,.06,[(1.06,1.91,0,2.40,"portal")])
box("existing_transom",10.21,1.09,1.96,.04,.79,.42,"glass")
for name,x,y,w,d,finish in [
    ('master',0,4.32,4.05,3.04,'oak'),('study',4.11,4.32,2.37,3.04,'oak'),
    ('bath',0,2.56,bath_partition,1.70,'tile'),
    ('hall',bath_partition+.06,2.56,6.52-bath_partition-.06,1.70,'oak'),
    ('entry',2.99,1.05,3.53,1.51,'oak'),('coat',2.99,0,.91,1.05,'tile'),
    ('wc',3.96,0,1,.99,'tile'),('pantry',5.02,0,1.08,.99,'tile'),
    ('lounge',7.47,2.40,5.04,4.1,'oak'),('dining',7.47,.22,2.73,2.18,'oak'),
    ('kitchen',10.20,.22,2.31,2.18,'oak'),('balcony',6.58,6.50,5.93,1.24,'stone'),
    ('balcony_tip',8.48,7.74,2.85,.40,'stone')]:
    box('floor_'+name,x,y,-.09,w,d,.09,finish)
    if name not in ('balcony','balcony_tip'):
        box('ceiling_'+name,x,y,height,w,d,.13)
for name,x,y,w,d,finish in [
    ('hall',2.45,2.56,4.07,1.70,'carpet'),('entry',2.99,1.05,3.53,1.51,'carpet'),
    ('dining',7.47,.22,2.73,2.12,'tile'),('kitchen',10.26,.22,2.25,2.12,'slate')]:
    box('existing_floor_'+name,x,y,0,w,d,.009,finish)
box("terrace_parapet",6.58,7.66,0,1.90,.08,.92,"stone")
box("terrace_parapet_right",11.33,7.66,0,1.18,.08,.92,"stone")
box("terrace_rail",8.48,8.09,.94,2.85,.05,.06,"white")
for i in range(25):
    box(f"rail_{i}",8.50+i*.115,8.10,0,.017,.024,.95,"white")
for i,x in enumerate((8.48,11.31)):
    box(f"rail_return_{i}",x,7.71,0,.03,.40,.96,"white")
# Existing fixtures observed in the recent interior photographs.
for i,(x,y,w) in enumerate(((1.54,7.12,.80),(4.83,7.12,.59),(9.05,6.30,.79))):
    box(f'existing_heater_{i}',x,y,.11,w,.20,.63,'bronze')
    for j in range(14):
        box(f'existing_grille_{i}_{j}',x+.036+j*(w-.07)/14,y-.005,.17,.018,.009,.49,'black')
box('existing_ac',11.92,5.22,2.30,.32,.95,.27,'white')
box('existing_ac_vent',11.913,5.29,2.35,.008,.81,.039,'black')
for i in range(5):
    box(f'existing_hall_cupboard_{i}',2.46+i*.53,2.57,.06,.518,.49,2.49,'cream')
    box(f'existing_cupboard_seam_{i}',2.46+i*.53,3.061,1.80,.518,.008,.008,'walnut')
for i in range(4):
    box(f'existing_pantry_shelf_{i}',5.65,.042,.16+.49*i,.41,.81,.035,'white')
for x in (5.66,6.02):
    for y in (.057,.82):
        box(f'existing_pantry_leg_{int(x*100)}_{int(y*100)}',x,y,0,.03,.03,1.69,'steel')
box('existing_sofa_base',7.0,.62,.10,.85,1.52,.35,'linen')
box('existing_sofa_back',7.0,.62,.39,.22,1.52,.47,'linen')
for i,y in enumerate((.62,1.97)):
    box(f'existing_sofa_arm_{i}',7.14,y,.23,.71,.17,.39,'linen')
for bank,y in enumerate((.25,1.75)):
    box(f'existing_base_cabinets_{bank}',10.32,y,.07,2.10,.55,.80,'white')
    box(f'existing_worktop_{bank}',10.28,y-.016,.87,2.16,.59,.041,'slate')
    box(f'existing_backsplash_{bank}',10.30,y-.016 if bank==0 else y+.55,.91,2.16,.018,.54,'white')
    for i in range(4):
        box(f'existing_cabinet_pull_{bank}_{i}',10.50+i*.46,y+.557 if bank==0 else y-.024,.73,.11,.025,.018,'black')
    for i in range(3):
        box(f'existing_shelf_{bank}_{i}',10.34,y+.09,1.46+i*.32,1.74,.34,.027,'white')
box('existing_range',10.29,1.72,.05,.50,.58,.86,'white')
box('existing_oven_glass',10.34,1.712,.20,.41,.014,.39,'black')
box('existing_sink',11.88,1.83,.91,.42,.34,.025,'steel')
box('existing_dishwasher',11.18,1.732,.08,.58,.023,.75,'black')
box('existing_wc_tile_back',3.96,.014,0,1,.018,1.19,'slate')
box('existing_wc_tile_side',4.936,.028,0,.018,.96,1.19,'slate')
cylinder('wc_pedestal',4.45,.43,0,.105,.35,'white')
cylinder('wc_bowl',4.45,.36,.25,.185,.16,'white')
box('existing_wc_cistern',4.22,.04,1.93,.43,.20,.32,'white')
box('existing_wc_pipe',4.416,.11,.43,.032,.032,1.50,'white')
box('bath_original_tiles_lower',.16,2.58,0,.017,.85,1.86,'tile')
box('bath_original_tiles_upper',0,3.43,0,.017,.81,1.86,'tile')
script.append('existing_bath_tub = box(720,1660,620) | cut(box(590,1510,620) | move(0,0,220)) | move(700,3410,310) | mat("white",color=(0.92,0.91,0.86))')
box('existing_basin',1.55,2.59,.77,.48,.42,.15,'white')
box('existing_bath_rod',.34,2.97,2.16,.76,.024,.024,'steel')
box('existing_entry_transom',2.92,1.17,2.37,.05,.80,.23,'glass')
box('existing_hall_mirror',5.22,2.34,.61,.025,.18,1.46,'steel')
box('existing_gas_pipe',3.04,2.08,2.39,3.38,.034,.034,'cream')
box('existing_kitchen_pipe',10.27,2.27,2.46,2.1,.032,.032,'cream')
for i,(x,y) in enumerate(((2,5.8),(5.2,5.7),(9.5,4.5),(8.6,1.3),(11.4,1.3),(4.3,1.8),(1.4,3.4))):
    cylinder(f'ceiling_lamp_{i}',x,y,2.605,.15,.075,'white')
# Context is a schematic massing model. Ground and adjacent structures are separately switchable.
box('context_ground',-15,-16,-5.80,43,41,.19,'grass')
box('context_building_base',-.42,-.19,-5.60,13.34,7.90,5.49,'stone')
box('context_neighbor',-9,1,-5.60,5.2,6.7,7.3,'stone')
box('context_path',-15,11,-5.60,42,1.45,.04,'asphalt')
for i,(x,y,h,r) in enumerate([(-4,12,5,1.7),(-8,15,6,2.3),(4,16,6.3,2.2),(9,14,4.9,1.9),(15,17,7,2.4),(19,9,5.9,1.9),(21,4,5,1.5)]):
    cylinder(f'context_trunk_{i}',x,y,-5.6,.18,h*.62,'walnut')
    cylinder(f'context_canopy_{i}',x,y,-5.6+h*.42,r,h*.58,'leaf',top=True)

# Exact object dimensions from the spreadsheet, with placement independent of old mesh boxes.
island_origin = (10.27,1.72,0)
island_size = (2.21,.94,.92)
island_end_panel = .105
recess_depth = .42
recess_height = .875
stool_size = (.40,.36,.78)
stool_origin = (10.69,2.27,0)
stool_spacing = .97
assert island_origin[0]+island_end_panel<stool_origin[0]
assert stool_origin[0]+stool_spacing+stool_size[0]<island_origin[0]+island_size[0]-island_end_panel
assert island_origin[1]+island_size[1]-recess_depth<stool_origin[1]
assert stool_origin[1]+stool_size[1]<island_origin[1]+island_size[1]
assert stool_size[2]<recess_height
placements = [
    ('bed',(.14,4.78,0),(1.98,2.14,1),90,1),
    ('nightstand',(.17,4.34,0),(.40,.39,.54),90,2),
    ('sideboard',(3.64,5.00,0),(1.60,.40,.80),90,1),
    ('sectional',(10.10,3.76,0),(2.36,1.64,.84),90,1),
    ('chair',(8.41,3.62,0),(.66,.76,.81),270,2),
    ('coffee',(9.39,3.98,0),(.85,.85,.39),0,1),
    ('rug',(8.39,3.26,0),(3.65,2.90,.014),0,1),
    ('shelves',(12.16,2.83,0),(3.66,.34,2.68),90,1),
    ('island',island_origin,island_size,0,1),
    ('stool',stool_origin,stool_size,0,2),
    ('pendant',(10.75,2.02,1.73),(.35,.35,.036),0,2),
    ('galley',(10.27,.23,0),(2.20,.62,2.68),0,1),
    ('dining',(8.29,.88,0),(1.12,1.12,.75),0,1),
    ('diningchair',(7.86,1.18,0),(.52,.52,.80),0,4),
    ('print',(7.472,1.53,1.13),(.76,.035,.98),270,1),
    ('desk',(4.11,4.32,0),(3.02,2.12,.74),90,1),
    ('tub',(.34,2.58,0),(1.66,.72,.62),90,1),
    ('vanity',(1.43,2.58,.22),(.60,.42,.50),0,1),
    ('blocks',(1.00,2.58,.62),(.78,.08,2.06),90,1),
    ('hallfloor',(2.45,1.05,0),(4.07,3.21,.009),0,1),
    ('wardrobe',(bath_partition+.06,2.56,0),(3.08,.51,2.68),0,1),
    ('radiator',(8.96,6.20,.12),(1.75,.26,.26),0,1),
    ('laundry',(5.25,.075,0),(.60,.64,1.72),0,1),
    ('speaker',(7.48,2.775,1.08),(.27,.28,.55),270,2),
    ('bedside_sconce',(0,4.40,1.15),(.28,.42,.42),270,2),
]
assert len(items)==len(placements)
for index,(item,(kind,origin,dimensions,rotation,count)) in enumerate(zip(items,placements)):
    w,d,h=dimensions
    catalog = re.match(r'(Ø )?([\d.]+) × ([\d.]+)(?: × ([\d.]+))? cm', item['dimensions'])
    if catalog:
        round_item, a, b, c = catalog.groups()
        centimeters = (a,a,b) if round_item else (a,b,c)
        assert all(abs(float(v)/100-size)<.0001 for v,size in zip(centimeters,dimensions)), item['id']
    item_specs[item['id']] = dict(kind=kind, dimensions=dimensions, prefix=f'item_{index:02d}_', front={'bedside_sconce':[1,.70],'speaker':[1,.24],'laundry':[.38,-1],'wardrobe':[.35,-1],'print':[1,.18],'galley':[.52,-1],'island':[1,1],'pendant':[1,1],'sectional':[-1,0],'bed':[-1,0],'chair':[1,0],'diningchair':[1,0]}.get(kind))
    if kind=='speaker':
        item_specs[item['id']]['mounts']=[]
    if kind=='hallfloor':
        # The marker is tied to the room finish already included in the shell.
        item_specs[item['id']]['anchor']=[4.12,2.36,.12]
        continue
    for i in range(count):
        x,y,z=origin
        offsets = {'nightstand': [(0,0),(0,2.59)],'bedside_sconce':[(0,0),(0,2.59)],'chair':[(0,0),(0,1.0)],'stool':[(0,0),(stool_spacing,0)],'pendant':[(0,0),(.91,0)],'speaker':[(0,0),(0,3.25)],'diningchair':[(0,0),(1.46,0),(.73,-.72),(.73,.72)]}
        if kind in offsets:
            dx,dy=offsets[kind][i]
            x,y=x+dx,y+dy
        angle=rotation if kind!='diningchair' else (270,90,0,180)[i]
        prefix=f'item_{index:02d}_{i}_'
        def detail(label,lx,ly,lz,lw,ld,lh,finish,bevel=0):
            if kind=='sectional':
                lx=w-lx-lw
            # Convert local width/depth to world axes, retaining the exact envelope.
            if angle==90:
                lx,ly,lw,ld=d-ly-ld,lx,ld,lw
            elif angle==180:
                lx,ly=w-lx-lw,d-ly-ld
            elif angle==270:
                lx,ly,lw,ld=ly,w-lx-lw,ld,lw
            box(prefix+label,x+lx,y+ly,z+lz,lw,ld,lh,finish,bevel)
        def plush(label,lx,ly,lz,lw,ld,lh,rings=PLUSH,shape=4,finish='velvet',turn=0):
            if kind=='sectional':
                lx=w-lx-lw
                turn=-turn
            cx,cy=lx+lw/2,ly+ld/2
            px,py={0:(cx,cy),90:(d-cy,cx),180:(w-cx,d-cy),270:(cy,w-cx)}[angle]
            soft_form(prefix+label,(x+px,y+py,z+lz),lw,ld,lh,rings,shape=shape,
                      rotation=((0,0,angle+turn),),finish=finish,seam=kind=='sectional' and label.endswith('_cushion'))
        def legs(level,color='walnut'):
            for j,(xx,yy) in enumerate(((.04,.04),(w-.085,.04),(.04,d-.085),(w-.085,d-.085))):
                detail('leg'+str(j),xx,yy,0,.045,.045,level,color)
        if kind=='bed':
            plush('frame',0,0,0,w,d,.32,shape=6.5,finish='cognac')
            plush('head',0,d-.14,.30,w,.14,h-.30,shape=5,finish='cognac')
            plush('mattress',.045,.04,.32,w-.09,d-.22,.21,shape=6,finish='linen')
            for j in range(2):
                plush('pillow'+str(j),.13+j*.88,d-.60,.51,.73,.39,.16,shape=3.7,finish='linen',turn=3*(-1)**j)
            plush('throw',.055,.10,.523,w-.11,.60,.034,shape=6,finish='rust')
        elif kind in ('nightstand','sideboard','vanity'):
            foot=0 if kind=='vanity' else .13
            if foot: legs(foot,'black' if kind=='nightstand' else 'oak')
            coat='oak' if kind=='sideboard' else ('bath' if kind=='vanity' else 'walnut')
            detail('case',0,0,foot,w,d-.018,h-foot,coat)
            n=3 if kind=='sideboard' else 2
            for j in range(n):
                xx,zz,ww,hh=(j*w/n,foot,w/n,h-foot) if n==3 else (0,foot+j*(h-foot)/n,w,(h-foot)/n)
                detail('panel'+str(j),xx+.003,d-.018,zz+.003,ww-.006,.018,hh-.006,coat)
        elif kind=='sectional':
            # Local front is +y. The placement helpers mirror this profile so the chaise appears on the viewer’s left.
            for j,(xx,yy) in enumerate(((.12,.15),(1.04,.15),(2.15,.15),(.13,1.48),(.82,1.48),(2.15,.84))):
                detail('foot'+str(j),xx,yy,0,.065,.060,.038,'black',.009)
            # Deep upholstered seat units, separate from the soft top cushions.
            plush('chaise_foundation',0,.055,.034,.962,1.585,.343,shape=5)
            plush('seat_foundation',.958,.055,.034,1.402,.975,.343,shape=5)
            plush('chaise_cushion',.065,.205,.251,.899,1.435,.201,shape=4.2)
            plush('seat_cushion',.968,.205,.251,1.267,.832,.199,shape=4.5)
            plush('rear_support',.087,0,.12,2.186,.232,.582,shape=5)
            back=[(0,.84,.021),(.06,.937,.015),(.18,.989,.007),(.36,1,0),(.71,1,-.027),
                  (.90,.971,-.041),(.978,.875,-.046),(1,.726,-.05)]
            plush('back_pillow_left',.163,.095,.406,.992,.298,.434,back,4.4)
            plush('back_pillow_right',1.163,.093,.407,1.035,.304,.433,back,4.4)
            for j,cx in enumerate((.143,w-.143)):
                # Along the arm, several cross sections capture the rolled nose and taper.
                soft_form(prefix+f'rolled_arm{j}',(x+d-.97,y+cx,z+.458),.286,.278,.786,ARM,
                          shape=2.28,rotation=((90,0,0),(0,0,90)))
            pillow=[(0,.69,0),(.046,.82,0),(.15,.943,0),(.34,1,0),(.64,.99,-.021),
                    (.83,.933,-.047),(.95,.785,-.066),(1,.64,-.072)]
            plush('scatter_left',.23,.424,.416,.344,.296,.302,pillow,3.8,turn=19)
            plush('scatter_right',1.807,.443,.413,.321,.287,.293,pillow,3.6,turn=-22)
        elif kind=='diningchair':
            def rail(label,points,radius=.012):
                def to_world(px,py,pz):
                    px,py={0:(px,py),90:(d-py,px),180:(w-px,d-py),270:(py,w-px)}[angle]
                    return px,py,pz
                tubular(prefix+label,[to_world(*p) for p in points],(x,y,z),radius)

            # Continuous floor loop with curved uprights at the front of the seat.
            half=[
                (.021,.188,.451),(.021,.363,.451),(.021,.413,.448),(.021,.451,.436),
                (.021,.484,.413),(.021,.504,.379),(.021,.508,.341),(.021,.508,.058),
                (.021,.505,.039),(.021,.494,.023),(.021,.476,.014),(.021,.453,.012),
                (.021,.060,.012),(.024,.043,.012),(.034,.028,.012),(.050,.018,.012),
                (.069,.014,.012)
            ]
            rail('cantilever_loop',half+[(w-a,b,c) for a,b,c in reversed(half)])
            for j,xx in enumerate((.021,w-.021)):
                rail(f'arm_support_{j}',[(xx,.423,.617),(xx,.154,.617),(xx,.101,.613),
                     (xx,.068,.594),(xx,.053,.552),(xx,.059,.501),(xx,.085,.466),
                     (xx,.121,.449),(xx,.188,.449)],.0105)
                rail(f'back_strut_{j}',[(xx,.143,.449),(xx,.108,.532),(xx,.080,.616),
                     (xx,.049,.714),(xx,.025,.782)],.010)
                detail(f'arm_pad_{j}',0 if j==0 else w-.044,.145,.617,.044,.291,.021,'saddle_leather',.007)
                detail(f'glide_{j}',xx-.010,.493,0,.020,.027,.014,'black',.004)
            plush('seat_sling',.038,.106,.423,w-.076,.356,.036,shape=6.9,finish='saddle_leather')
            lean=[(0,.92,.043),(.06,.98,.038),(.22,1,.028),(.65,1,.004),
                  (.91,.98,-.024),(1,.93,-.03068)]
            plush('back_sling',.039,.029,.571,w-.078,.048,h-.571,lean,6.1,'saddle_leather')
        elif kind in ('chair','stool'):
            seat=h if kind=='stool' else .45
            if kind=='chair':
                for j,lx in enumerate((.042,w-.065)):
                    detail(f'sled_{j}',lx,0,0,.022,d,.022,'steel',.004)
                    detail(f'front_post_{j}',lx,d-.028,.022,.022,.022,seat-.097,'steel',.004)
                    detail(f'back_post_{j}',lx,.026,.022,.022,.022,seat-.097,'steel',.004)
            else:
                legs(seat-.075,'walnut')
            if kind=='chair':
                plush('seat',0,0,.346,w,d,.121,shape=4.2,finish='espresso')
                back=[(0,.84,.025),(.12,1,.028),(.55,1,.005),(.83,.974,-.014),(1,.86,-.017)]
                plush('back',0,.104,.41,w,.147,h-.41,back,4.0,'espresso')
            else:
                detail('seat',0,0,seat-.075,w,d,.075,'walnut',.017)
        elif kind=='coffee':
            corner=.050
            outline=[]
            for cx,cy,start in ((w-corner,d-corner,0),(corner,d-corner,90),
                                (corner,corner,180),(w-corner,corner,270)):
                for sample in range(13):
                    rad=math.radians(start+sample*7.5)
                    outline.append(f"({mm(cx+corner*math.cos(rad))},{mm(cy+corner*math.sin(rad))})")
            profile=','.join(outline)
            part(prefix+'brown_glass_top',f'extrude2d([{profile}],{mm(h-.009)},{mm(h)})',
                 (x,y,z),'brown_glass')

            # Each side is one continuous U tube. Adjacent sides form twin legs at each corner.
            inset=.016
            bend=.058
            axis=.067
            rail_z=h-.021
            arc_z=rail_z-bend
            center_left=axis+bend
            center_right=w-center_left
            left=[(center_left+bend*math.cos(math.radians(180-i*7.5)),inset,
                   arc_z+bend*math.sin(math.radians(180-i*7.5))) for i in range(13)]
            right=[(center_right+bend*math.cos(math.radians(90-i*7.5)),inset,
                    arc_z+bend*math.sin(math.radians(90-i*7.5))) for i in range(13)]
            path=[(axis,inset,.009),*left,*right,(w-axis,inset,.009)]
            transform=((lambda a,b:(a,b)),(lambda a,b:(w-b,a)),
                       (lambda a,b:(w-a,d-b)),(lambda a,b:(b,d-a)))
            def tube(label,points,r,finish='chrome'):
                tubular(prefix+label,points,(x,y,z),r,finish)
            for j,rotate in enumerate(transform):
                tube(f'rail_{j}',[(*rotate(a,b),c) for a,b,c in path],.012)
                for k,foot_x in enumerate((axis,w-axis)):
                    fx,fy=rotate(foot_x,inset)
                    cylinder(prefix+f'foot_{j}_{k}',x+fx,y+fy,z,.0118,.011,'chrome')
                for k,level in enumerate((.061,.267)):
                    tube(f'corner_brace_{j}_{k}',[(*rotate(axis,inset),level),
                                                 (*rotate(inset,axis),level)],.0065)
        elif kind=='dining':
            leg=h-.045
            pedestal=[(0,0),(.20*w,0),(.213*w,.023),(.176*w,.071),(.112*w,leg*.51),
                      (.132*w,leg-.02),(.22*w,leg),(0,leg)]
            edge=[(0,leg),(.48*w,leg),(.496*w,leg+.007),(.5*w,leg+.015),
                  (.5*w,h-.010),(.488*w,h),(0,h)]
            for label,profile,finish in (('pedestal',pedestal,'walnut'),('top',edge,'walnut')):
                section=','.join(f'({mm(radius)},{mm(level)})' for radius,level in profile)
                part(prefix+label,f'revolve([{section}],segs=64) | smooth(angle=45)',(x+w/2,y+d/2,z),finish)
        elif kind=='island':
            # Cut through the living face and underside, leaving tiled floor-length ends.
            cutter=f'box({mm(w-2*island_end_panel)},{mm(recess_depth+.02)},{mm(recess_height+.02)}) | move(0,{mm(d/2-recess_depth/2+.01)},{mm(recess_height/2-h/2-.01)})'
            part(prefix+'tiled_body',f'box({mm(w)},{mm(d)},{mm(h)}) | cut({cutter})',
                 (x+w/2,y+d/2,z+h/2),'oxblood_tile')
        elif kind in ('shelves','galley','desk'):
            wood='walnut'
            if kind=='shelves':
                for j in range(6):
                    detail('shelf'+str(j),0,0,j*(h-.034)/5,w,d,.034,wood)
                for j in range(6):
                    detail('post'+str(j),j*(w-.032)/5,0,0,.032,d,h,wood)
            elif kind=='desk':
                # Local axes rotate so the long run follows the west wall.
                # Scribe the last 30 mm of the window return around the masonry nib.
                detail('west_worktop',0,d-.635,h-.038,w,.635,.038,wood)
                detail('window_worktop',w-.635,.03,h-.038,.635,d-.665,.038,wood)
                detail('scribe_end',w-.635,0,h-.038,.035,.03,.038,wood)
                detail('extension_support',.055,d-.60,0,.045,.045,h-.038,'black')
                for j,(xx,yy,ww,dd) in enumerate((
                    (.885,d-.58,.66,.35),(w-.68,d-.58,.63,.35),(w-.57,.07,.35,.64)
                )):
                    detail('eket'+str(j),xx,yy,0,ww,dd,.701,'slate')
                    detail('reveal'+str(j),xx+.008,yy-.004,.10,ww-.016,.005,.009,'black')
            else:
                stainless_worktop(prefix,x,y,w,d)
                detail('upper',0,0,1.51,w,.36,h-1.51,wood)

        elif kind=='pendant':
            center=(x+w/2,y+d/2,z)
            def lathe(label,profile,finish):
                points=','.join(f'({mm(r)},{mm(level)})' for r,level in profile)
                part(prefix+label,f'revolve([{points}],segs=96) | smooth(angle=45)',center,finish)
            # Hollow pressed-steel shade with a rounded rim and a low shoulder.
            lathe('shade',[
                (.013,.036),(.046,.036),(.083,.034),(.119,.030),(.148,.025),
                (.162,.020),(.170,.015),(.174,.011),(.175,.007),(.174,.004),
                (.171,.001),(.165,0),(.162,.002),(.162,.005),(.165,.005),
                (.170,.007),(.168,.011),(.160,.016),(.147,.021),(.118,.026),
                (.082,.030),(.045,.032),(.013,.032),(.013,.036)
            ],'burgundy')
            lathe('warm_reflector',[
                (.019,.030),(.055,.029),(.092,.025),(.125,.020),(.151,.012),(.162,.006),
                (.162,.0075),(.151,.0135),(.125,.0215),(.092,.0265),(.055,.0305),
                (.019,.0315),(.019,.030)
            ],'reflector')
            lathe('chrome_stem',[
                (.003,.113),(.017,.113),(.019,.111),(.019,.049),(.021,.046),
                (.040,.042),(.050,.038),(.050,.035),(.028,.035),(.013,.037),
                (.012,.044),(.003,.051),(.003,.113)
            ],'chrome')
            lathe('glass_sleeve',[
                (.057,-.027),(.060,-.027),(.060,.014),(.057,.014),(.057,-.027)
            ],'clear_diffuser')
            lathe('chrome_lower_ring',[
                (.046,-.030),(.059,-.030),(.064,-.027),(.065,-.024),(.065,-.020),
                (.060,-.020),(.059,-.023),(.046,-.023),(.046,-.030)
            ],'chrome')
            lathe('bulb',[
                (0,-.021),(.011,-.019),(.018,-.015),(.021,-.007),(.022,.002),
                (.020,.011),(.014,.019),(.011,.026),(0,.026)
            ],'bulb')
            for j in range(3):
                angle=math.tau*j/3
                cylinder(prefix+f'pin_{j}',center[0]+.052*math.cos(angle),center[1]+.052*math.sin(angle),
                         z-.025,.00155,.053,'chrome')
            cylinder(prefix+'cable_tip',center[0],center[1],z+.111,.0031,.075,'black')
            cylinder(prefix+'cord',center[0],center[1],z+.186,.0031,height-z-.186,'black')
            cylinder(prefix+'canopy',center[0],center[1],height-.026,.055,.026,'burgundy')
        elif kind=='tub':
            # Solid rounded shell with a real recessed basin.
            world_w,world_d=(d,w)
            script.append(f'{prefix}body = box({mm(world_w)},{mm(world_d)},{mm(h)}) | cut(box({mm(world_w-.13)},{mm(world_d-.15)},{mm(h)}) | move(0,0,{mm(.22)})) | move({mm(x+world_w/2)},{mm(y+world_d/2)},{mm(z+h/2)}) | mat("bath_mosaic",color={palette["bath_mosaic"]})')
        elif kind=='blocks':
            detail('splash_glass',.009,.030,.018,w-.018,.012,h-.036,'clear_diffuser')
            detail('head_track',0,0,h-.021,w,d,.021,'bronze')
            detail('rim_track',0,0,0,w,d,.020,'bronze')
            detail('wall_jamb',0,.025,.02,.026,.037,h-.041,'bronze')
            detail('grip',w-.077,.009,.68,.018,.058,.24,'bronze')
        elif kind=='wardrobe':
            detail('case',0,0,.065,w,d-.028,h-.107,'walnut')
            detail('recessed_plinth',.022,0,0,w-.044,d-.074,.073,'walnut')
            detail('ceiling_scribe',0,0,h-.042,w,d,.042,'walnut')
            bay_width=w/5
            for j in range(5):
                left=j*bay_width+.004
                detail(f'door_{j}',left,d-.029,.073,bay_width-.008,.025,1.943,'walnut',.0015)
                detail(f'loft_door_{j}',left,d-.029,2.024,bay_width-.008,.025,.606,'walnut',.0015)
                pull=left+(.056 if j%2 else bay_width-.071)
                detail(f'pull_{j}',pull,d-.010,1.07,.015,.010,.150,'bronze',.002)
                detail(f'loft_pull_{j}',pull,d-.010,2.055,.015,.010,.053,'bronze',.002)
        elif kind=='radiator':
            profile=[(0,0),(.096,0),(.109,.015),(.112,.032)]
            for j in range(1,121):
                position=.032+(w-.064)*j/121
                radius=.112+.018*math.sin(math.tau*j/10+math.pi/2)
                profile.append((radius,position))
            profile.extend([(.112,w-.032),(.109,w-.015),(.096,w),(0,w)])
            section=','.join(f'({mm(radius)},{mm(position)})' for radius,position in profile)
            part(prefix+'milano_body',f'revolve([{section}],segs=40) | smooth(angle=45) | rot(0,90,0)',
                 (x,y+d/2,z+h/2),'dark_bronze')
        elif kind=='laundry':
            detail('stacking_kit',.025,.028,.84,w-.05,d-.08,.02,'cream')
            for j,(base,tall) in enumerate(((0,.84),(.86,.86))):
                label=f'machine_{j}_'
                detail(label+'case',0,0,base,w,d-.018,tall,'white',.008)
                detail(label+'fascia',.018,d-.021,base+tall-.117,w-.036,.018,.097,'cream',.004)
                detail(label+'display',.365,d-.005,base+tall-.080,.149,.005,.033,'screen')
                if j==0:
                    detail(label+'detergent_drawer',.032,d-.005,base+tall-.083,.171,.005,.037,'white')
                part(prefix+label+'dial','cyl(25,12,segs=32) | rot(-90,0,0)',
                     (x+.292,y+d-.006,z+base+tall-.066),'steel')
                part(prefix+label+'door_trim',
                     'revolve([(185,0),(208,0),(214,4),(211,14),(185,14),(185,0)],segs=64) | rot(-90,0,0)',
                     (x+w/2,y+d-.014,z+base+.40),'steel')
                part(prefix+label+'door_window','cyl(185,8,segs=64) | rot(-90,0,0)',
                     (x+w/2,y+d-.008,z+base+.40),'screen')
                detail(label+'door_pull',.454,d-.009,base+.374,.033,.009,.051,'black',.003)
        elif kind=='speaker':
            item_specs[item['id']]['mounts'].append({
                'pivot':[x+d/2,y+w/2,z], 'toe':8 if i==0 else -8, 'wallOffset':.018
            })
            detail('cabinet',0,0,0,w,d-.018,h,'burgundy',.003)
            detail('cream_baffle',.005,d-.018,.005,w-.010,.009,h-.010,'cream',.002)
            for name,level,radius,offset in (('woofer',.168,.100,0),('midrange',.360,.060,.019),('tweeter',.465,.035,.030)):
                profile=[(0,0),(radius,0),(radius,.004),(radius*.94,.009),
                         (radius*.82,.008),(radius*.48,.0025),(radius*.29,.005),
                         (radius*.17,.007),(0,.008)]
                outline=','.join(f'({mm(r)},{mm(z)})' for r,z in profile)
                part(prefix+name,f'revolve([{outline}],segs=64) | smooth(angle=45) | rot(0,90,0)',
                     (x+d-.009,y+w/2+offset*(1 if i==0 else -1),z+level),'screen')
            for j,(xx,zz) in enumerate(((.019,.02),(w-.019,.02),(.019,h-.02),(w-.019,h-.02))):
                part(prefix+f'baffle_screw_{j}','cyl(2.4,2,segs=12) | rot(0,90,0)',
                     (x+d-.008,y+w-xx,z+zz),'steel')
        elif kind=='bedside_sconce':
            cy=y+w/2
            box(prefix+'backplate',x,cy-.031,z,.031,.062,.197,'dark_bronze',.007)
            tubular(prefix+'arm',[(x+.031,cy,z+.102),(x+.077,cy,z+.102),
                    (x+.084,cy,z+.254),(x+.095,cy,z+.319),(x+.119,cy,z+.365),
                    (x+.155,cy,z+.394),(x+.205,cy,z+.409),(x+.252,cy,z+.411),
                    (x+.338,cy,z+.411)],(0,0,0),.009,'dark_bronze')
            cylinder(prefix+'shade_cap',x+.280,cy,z+.373,.042,.029,'dark_bronze')
            shell=[(.113,.091),(.124,.107),(.135,.137),(.140,.177),(.137,.224),
                   (.124,.269),(.104,.309),(.075,.342),(.041,.369),(.015,.377),
                   (.015,.371),(.039,.363),(.072,.337),(.099,.306),(.120,.268),
                   (.133,.223),(.136,.177),(.131,.139),(.120,.108),(.109,.091),(.113,.091)]
            profile=','.join(f'({mm(radius)},{mm(level)})' for radius,level in shell)
            part(prefix+'amber_shade',f'revolve([{profile}],segs=64) | smooth(angle=45)',
                 (x+.280,cy,z),'amber_glass')
            cylinder(prefix+'bulb_socket',x+.280,cy,z+.278,.022,.097,'dark_bronze')
            bulb=[(0,.162),(.024,.168),(.034,.192),(.032,.221),(.022,.244),(.014,.260),(0,.260)]
            profile=','.join(f'({mm(radius)},{mm(level)})' for radius,level in bulb)
            part(prefix+'lamp_bulb',f'revolve([{profile}],segs=40) | smooth(angle=45)',
                 (x+.280,cy,z),'bulb')
        elif kind=='rug':
            detail('pile',.013,.013,0,w-.026,d-.026,h,'rust')
            for j,(xx,yy,ww,dd) in enumerate(((0,0,w,.013),(0,d-.013,w,.013),(0,.013,.013,d-.026),(w-.013,.013,.013,d-.026))):
                detail('binding'+str(j),xx,yy,0,ww,dd,h,'rug_binding')
        elif kind=='print':
            frame=.022
            # Recess the artwork behind the frame and keep it clear of the backing face.
            detail('backing',0,0,0,w,.018,h,'walnut')
            detail('frame_top',0,.018,h-frame,w,d-.018,frame,'walnut')
            detail('frame_bottom',0,.018,0,w,d-.018,frame,'walnut')
            detail('frame_left',0,.018,frame,frame,d-.018,h-2*frame,'walnut')
            detail('frame_right',w-frame,.018,frame,frame,d-.018,h-2*frame,'walnut')
            detail('poster',frame,.019,frame,w-2*frame,.010,h-2*frame,'bauhaus_paper')
        else:
            detail(kind,0,0,0,w,d,h,'walnut')
        if i==0:
            world_w,world_d=(d,w) if angle in (90,270) else (w,d)
            item_specs[item['id']]['anchor']=[x+world_w/2,y+world_d/2,z+h+.11]
            if kind=='stool':
                item_specs[item['id']]['anchor']=[x+(stool_spacing+w)/2,island_origin[1]+island_size[1]+.06,.68]
            elif kind=='wardrobe':
                item_specs[item['id']]['anchor']=[x+w/2,y+d+.07,1.43]
            elif kind=='laundry':
                item_specs[item['id']]['anchor']=[x+w/2,1.07,1.28]


def office_chair(prefix,cx,cy,angle):
    """Brown, padded swivel chair with chrome arms and a five-caster base."""
    face=math.radians(angle)
    co,si=math.cos(face),math.sin(face)
    def world(px,py,pz):
        return cx+px*co-py*si,cy+px*si+py*co,pz
    def cushion(label,px,py,z,w,d,h,bevel,finish='saddle_leather'):
        ww,dd=(d,w) if angle else (w,d)
        wx,wy,_=world(px,py,z)
        box(prefix+label,wx-ww/2,wy-dd/2,z,ww,dd,h,finish,bevel)
    def rail(label,path,radius,finish='chrome'):
        tubular(prefix+label,[world(*point) for point in path],(0,0,0),radius,finish)
    cylinder(prefix+'lift',cx,cy,.106,.024,.319,'chrome')
    cylinder(prefix+'lift_shroud',cx,cy,.116,.039,.159,'black')
    for i in range(5):
        a=i*math.tau/5
        dx,dy=math.cos(a),math.sin(a)
        rail(f'spoke_{i}',[(dx*.033,dy*.033,.139),(dx*.104,dy*.104,.122),
                            (dx*.226,dy*.226,.079),(dx*.253,dy*.253,.070)],.013)
        x,y,_=world(dx*.253,dy*.253,0)
        part(prefix+f'caster_{i}',f'cyl(25,27,segs=24) | rot(90,0,{angle+i*72})',(x,y,.026),'black')
    cushion('seat_base',0,.015,.397,.494,.49,.038,.015)
    cushion('seat_pad',0,.035,.43,.475,.45,.065,.023)
    cushion('back_carrier',0,-.224,.405,.49,.065,.60,.022)
    cushion('lumbar_pad',0,-.178,.55,.473,.094,.206,.037)
    cushion('upper_pad',0,-.203,.769,.473,.089,.222,.036)
    for i,x in enumerate((-.256,.256)):
        rail(f'back_frame_{i}',[(x,.18,.414),(x,-.128,.414),(x,-.209,.447),
                                  (x,-.242,.532),(x,-.252,.74),(x,-.265,.977)],.010)
        rail(f'arm_frame_{i}',[(x,.174,.438),(x,.181,.531),(x,.165,.611),
                                 (x,.134,.646),(x,.096,.655),(x,-.155,.655),
                                 (x,-.203,.638),(x,-.236,.613)],.012)
        cushion(f'arm_pad_{i}',x,-.029,.649,.047,.239,.027,.010)
    rail('height_lever',[(.052,.064,.369),(.166,.031,.358),(.231,.011,.351)],.006,'black')


office_chair('planned_office_chair_0_',5.18,6.69,0)
office_chair('planned_office_chair_1_',4.88,4.89,90)
for label,x,y,w,d in [('window',5.18,7.19,.54,.055),('west',4.26,4.89,.052,.52)]:
    cylinder('planned_screen_foot_'+label,x,y,.74,.095,.019,'black')
    cylinder('planned_screen_stand_'+label,x,y,.759,.020,.11,'steel')
    box('planned_screen_'+label,x-w/2,y-d/2,.872,w,d,.32,'screen')
# Renovation shower–bath accessories and tiled surrounds.
box('planned_bath_wall_west',.014,2.57,.62,.016,1.67,1.81,'bath_green_tile')
box('planned_bath_wall_north',.03,4.234,0,2.04,.016,2.43,'bath_green_tile')
box('planned_bath_wall_south',.03,2.56,0,2.04,.016,2.43,'bath_green_tile')
box('planned_bath_tub_ledge',.16,2.58,.46,.18,1.66,.16,'bath_mosaic')
box('planned_bath_step',1.06,3.54,0,.26,.68,.20,'bath_mosaic')
cylinder('planned_bath_tub_drain',.71,2.755,.222,.026,.005,'chrome')
tubular('planned_bath_shower_riser',[(.275,2.87,.88),(.275,2.87,2.16),
        (.29,2.87,2.19),(.70,2.87,2.19),(.72,2.87,2.17)],(0,0,0),.012,'bronze')
cylinder('planned_bath_rain_head',.72,2.87,2.145,.104,.022,'bronze')
cylinder('planned_bath_rain_face',.72,2.87,2.141,.095,.006,'chrome')
tubular('planned_bath_filler',[(.22,2.88,.81),(.46,2.88,.81),(.51,2.88,.775)],
        (0,0,0),.015,'bronze')
tubular('planned_bath_mixer',[(.247,2.78,.91),(.247,2.98,.91)],(0,0,0),.014,'bronze')

# Alternative kitchen occupies the same real room but removes the island and pendants.
# Full-wall plan: two integrated towers at the right-hand end from the living room.
for label,x in (('fridge',7.47),('pantry',8.07)):
    box(f'variant2_{label}_carcass',x,.22,0,.60,.597,height,'walnut')
    split= .74 if label=='fridge' else 1.52
    for i,(base,top) in enumerate(((.07,split),(split+.007,2.669))):
        box(f'variant2_{label}_door_{i}',x+.005,.817,base,.590,.021,top-base,'walnut',.002)
        box(f'variant2_{label}_pull_{i}',x+.062,.84,top-.24 if i==0 else base+.085,
            .018,.010,.143,'black',.002)
stainless_worktop('variant2_',8.67,.22,3.84,.62)

# Close-fitting floating shelves sized to the cabinets after toe-in.
for index,center_y in enumerate((2.91,6.16)):
    box(f'planned_speaker_shelf_{index}',7.47,center_y-.166,1.055,.33,.332,.025,'walnut',.002)
    box(f'planned_speaker_shelf_cleat_{index}',7.47,center_y-.115,1.018,.06,.23,.037,'walnut')

# An open display shelf above the prep area in the full-wall kitchen.
box('variant2_open_shelf',8.95,.227,1.58,3.56,.242,.043,'walnut',.004)
shelf_top=1.623
for i,x in enumerate((9.08,10.16,11.27,12.35)):
    box(f'variant2_shelf_bracket_{i}',x,.229,1.48,.028,.107,.102,'black',.003)
for i in range(4):
    cylinder(f'variant2_shelf_plate_{i}',9.167,.347,shelf_top+i*.014,.102,.017,'cream')
for i,x in enumerate((9.49,9.626)):
    profile=[(0,0),(.035,0),(.041,.014),(.044,.094),(.043,.097),
             (.039,.097),(.038,.088),(.032,.015),(0,.015)]
    section=','.join(f'({mm(r)},{mm(z)})' for r,z in profile)
    part(f'variant2_shelf_cup_{i}',f'revolve([{section}],segs=40) | smooth(angle=45)',
         (x,.349,shelf_top),'cream' if i==0 else 'bath')
    tubular(f'variant2_shelf_cup_{i}_handle',[(x+.04,.351,shelf_top+.078),
            (x+.066,.351,shelf_top+.068),(x+.07,.351,shelf_top+.045),
            (x+.051,.351,shelf_top+.029),(x+.041,.351,shelf_top+.030)],(0,0,0),.006,
            'cream' if i==0 else 'bath')
for i,(x,r,h) in enumerate(((9.91,.049,.153),(10.065,.054,.209),(10.225,.046,.128))):
    cylinder(f'variant2_shelf_canister_{i}',x,.340,shelf_top,r,h,'glass')
    cylinder(f'variant2_shelf_canister_fill_{i}',x,.340,shelf_top+.008,r-.007,h*.70,'linen')
    cylinder(f'variant2_shelf_canister_lid_{i}',x,.340,shelf_top+h,r+.002,.021,'walnut')


(ASSETS/'flat.forma').write_text('\n'.join(script)+'\n')
(ASSETS/'model.json').write_text(json.dumps({'doors':doors,'items':item_specs},indent=2)+'\n')
cli = os.environ.get("FORMA_CLI")
command = [cli] if cli else ["npx","--yes","forma-3d@0.4.6"]
subprocess.run(command+['eval','--strict','--scene','--out',str(ASSETS/'flat.glb'),str(ASSETS/'flat.forma')],check=True)
with tempfile.TemporaryDirectory() as output:
    preview = Path(output)/'preview.forma'
    hide = ('ceiling_', 'context_', 'variant2_', 'existing_', 'door_')
    preview.write_text('\n'.join(line for line in script if not line.startswith(hide))+'\n')
    subprocess.run(command+['eval','--strict','--scene','--render',str(ASSETS/'forma-preview.png'),
        '--view','top',str(preview)],check=True)

# Forma may share one mesh across differently scaled nodes. Verify transformed GLB bounds.
with (ASSETS/'flat.glb').open('rb') as binary:
    binary.read(12)
    chunk_length, _ = struct.unpack('<II', binary.read(8))
    gltf = json.loads(binary.read(chunk_length))
    buffer_length, _ = struct.unpack('<II', binary.read(8))
    positions = binary.read(buffer_length)
for spec in item_specs.values():
    for instance in range(4):
        prefix = spec['prefix'] + f'{instance}_'
        parts = [n for n in gltf['nodes'] if n['name'].startswith(prefix) and not n['name'].endswith('_cord')]
        if spec['kind']=='pendant':
            parts=[n for n in parts if n['name']==prefix+'shade']
        if not parts:
            continue
        vertices = []
        for node in parts:
            scale = node.get('scale', [1,1,1])
            translation = node.get('translation', [0,0,0])
            qx,qy,qz,qw = node.get('rotation', [0,0,0,1])
            for primitive in gltf['meshes'][node['mesh']]['primitives']:
                accessor = gltf['accessors'][primitive['attributes']['POSITION']]
                view = gltf['bufferViews'][accessor['bufferView']]
                start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
                for i in range(accessor['count']):
                    px,py,pz = (v*f for v,f in zip(
                        struct.unpack_from('<fff',positions,start+i*view.get('byteStride',12)),scale))
                    ux,uy,uz = 2*(qy*pz-qz*py),2*(qz*px-qx*pz),2*(qx*py-qy*px)
                    vertices.append((
                        px+qw*ux+qy*uz-qz*uy+translation[0],
                        py+qw*uy+qz*ux-qx*uz+translation[1],
                        pz+qw*uz+qx*uy-qy*ux+translation[2],
                    ))
        x,y,z = (max(v[i] for v in vertices)-min(v[i] for v in vertices) for i in range(3))
        width, depth, height_m = spec['dimensions']
        actual = (*sorted((x,z)), y)
        target = (*sorted((width,depth)), height_m)
        assert all(abs(a-b)<.0001 for a,b in zip(actual,target)), (prefix, actual, target)
print('Verified catalog object envelopes in the exported GLB.')
