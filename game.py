from ursina import *
from ursina.prefabs.first_person_controller import FirstPersonController
import math
import random

app = Ursina(title='Geamb — Crash Cars', borderless=False)
window.color = color.rgb32(120, 180, 255)

WORLD = 60

touch = {'f': False, 'b': False, 'l': False, 'r': False, 'gas': False, 'brake': False}

Sky()
ground = Entity(
    model='plane', scale=WORLD * 2, collider='box',
    texture='grass', texture_scale=(WORLD, WORLD), color=color.rgb32(150, 200, 120)
)


def make_building(x, z):
    h = random.uniform(3, 9)
    return Entity(
        model='cube', position=(x, h / 2, z),
        scale=(random.uniform(3, 6), h, random.uniform(3, 6)),
        texture='brick', color=color.rgb32(200, 200, 200), collider='box'
    )


def make_tree(x, z):
    trunk = Entity(model='cube', position=(x, 1, z), scale=(0.4, 2, 0.4),
                   color=color.rgb32(90, 60, 30), collider='box')
    Entity(parent=trunk, model='sphere', position=(0, 1.4, 0), scale=2.4,
           color=color.rgb32(40, 120, 40))
    return trunk


car_spawns = [(-8, -8), (8, -8), (-8, 8), (8, 8)]
occupied = [(0, 0)] + car_spawns


def free_spot(r_min=8, r_max=WORLD - 6):
    for _ in range(60):
        x = random.uniform(-r_max, r_max)
        z = random.uniform(-r_max, r_max)
        if abs(x) < r_min and abs(z) < r_min:
            continue
        if all((x - ox) ** 2 + (z - oz) ** 2 > 25 for ox, oz in occupied):
            occupied.append((x, z))
            return x, z
    return random.uniform(-r_max, r_max), random.uniform(-r_max, r_max)


for _ in range(14):
    x, z = free_spot()
    make_building(x, z)
for _ in range(20):
    x, z = free_spot()
    make_tree(x, z)
for _ in range(6):
    x, z = free_spot()
    Entity(model='cube', position=(x, 0.4, z), scale=(1.2, 0.8, 1.2),
           texture='white_cube', color=color.rgb32(200, 170, 60), collider='box')

player = FirstPersonController(position=(0, 2, 0), speed=6, jump_height=2.5)
player.cursor.color = color.rgba32(255, 255, 255, 100)


class NPC(Entity):
    def __init__(self, position):
        super().__init__(position=position)
        self.body = Entity(parent=self, model='cube', scale=(0.6, 1.1, 0.4),
                           position=(0, 0.75, 0),
                           color=color.rgb32(random.randint(80, 255), random.randint(80, 255), random.randint(80, 255)))
        self.head = Entity(parent=self, model='sphere', scale=0.45, position=(0, 1.55, 0),
                           color=color.rgb32(240, 200, 160))
        self.speed = random.uniform(1.5, 3)
        self.target = self.new_target()
        self.timer = 0

    def new_target(self):
        return Vec3(random.uniform(-WORLD + 4, WORLD - 4), 0, random.uniform(-WORLD + 4, WORLD - 4))

    def update(self):
        to_target = self.target - self.position
        to_target.y = 0
        self.timer += time.dt
        if to_target.length() < 1 or self.timer > 12:
            self.target = self.new_target()
            self.timer = 0
            return
        direction = to_target.normalized()
        self.position += direction * self.speed * time.dt
        target_angle = math.degrees(math.atan2(direction.x, direction.z))
        self.rotation_y = lerp_angle(self.rotation_y, target_angle, 6 * time.dt)
        self.body.rotation_x = math.sin(time.time() * 8) * 8


for _ in range(10):
    NPC(position=(random.uniform(-30, 30), 0, random.uniform(-30, 30)))


effects = []


class CrashEffect(Entity):
    def __init__(self, position, kind):
        super().__init__(position=position)
        self.kind = kind
        self.life = random.uniform(0.3, 0.6) if kind == 'spark' else random.uniform(0.8, 1.4)
        self.max_life = self.life
        if kind == 'spark':
            self.visual = Entity(parent=self, model='cube', scale=0.12,
                                 color=color.rgb32(255, 210, 60))
            self.velocity = Vec3(random.uniform(-4, 4), random.uniform(2, 6), random.uniform(-4, 4))
        else:
            self.visual = Entity(parent=self, model='sphere', scale=0.45,
                                 color=color.rgba32(90, 90, 90, 140))
            self.velocity = Vec3(random.uniform(-0.6, 0.6), random.uniform(1, 2), random.uniform(-0.6, 0.6))

    def advance(self, dt):
        self.life -= dt
        self.position += self.velocity * dt
        ratio = clamp(self.life / self.max_life, 0, 1)
        if self.kind == 'spark':
            self.velocity.y -= 9.8 * dt
            self.visual.color = color.rgba32(255, 210, 60, int(255 * ratio))
            size = 0.03 + 0.09 * ratio
        else:
            size = 0.45 + (1 - ratio) * 1.2
            self.visual.color = color.rgba32(90, 90, 90, int(140 * ratio))
        self.visual.scale = (size, size, size)
        return self.life > 0


def spawn_sparks(position):
    for _ in range(10):
        effects.append(CrashEffect(position, 'spark'))


def spawn_smoke(position):
    for _ in range(3):
        effects.append(CrashEffect(position, 'smoke'))


class Car(Entity):
    def __init__(self, name, position, body_color, max_speed, acceleration, durability,
                 body_scale, cabin_scale, cabin_position, style, wheel_radius):
        super().__init__(position=position)
        self.name = name
        self.max_speed = max_speed
        self.acceleration = acceleration
        self.durability = durability
        self.base_color = body_color
        self.body_scale = body_scale
        self.style = style
        self.spawn_position = Vec3(position)
        self.damage = 0
        self.crashes = 0
        self.speed = 0
        self.driven = False
        self.crash_cooldown = 0
        self.ray_height = max(0.6, body_scale[1] * 0.6)
        self.body = Entity(
            parent=self, model='cube', scale=body_scale,
            position=(0, 0.35 + body_scale[1] / 2, 0),
            color=body_color, collider='box'
        )
        self.body.car = self
        self.cabin = Entity(parent=self, model='cube', scale=cabin_scale,
                            position=cabin_position, color=color.rgb32(40, 60, 120))
        self.wheels = []
        wheel_x = body_scale[0] * 0.45
        wheel_zs = [-body_scale[2] * 0.32, body_scale[2] * 0.32]
        if style == 'belaz':
            wheel_zs.append(0)
        for wx in (-wheel_x, wheel_x):
            for wz in wheel_zs:
                self.wheels.append(Entity(
                    parent=self, model='sphere',
                    scale=(wheel_radius * 0.45, wheel_radius, wheel_radius),
                    position=(wx, wheel_radius, wz), color=color.rgb32(20, 20, 20)
                ))
        if style == 'suv':
            for wx in (-0.75, 0.75):
                Entity(parent=self, model='cube', scale=(0.12, 0.12, 2),
                       position=(wx, 2.05, -0.2), color=color.rgb32(30, 30, 30))
        elif style == 'supercar':
            Entity(parent=self, model='cube', scale=(1.8, 0.12, 0.5),
                   position=(0, 1.1, -1.8), color=body_color)
        elif style == 'belaz':
            Entity(parent=self, model='cube', scale=(3.6, 1.8, 3.8),
                   position=(0, 3, -1.2), color=color.rgb32(180, 140, 20))

    def update(self):
        dt = min(time.dt, 0.05)
        self.crash_cooldown = max(0, self.crash_cooldown - dt)
        if self.damage > self.durability * 0.6 and random.random() < dt * 4:
            spawn_smoke(self.world_position + Vec3(0, self.body_scale[1] + 0.5, 0))
        if not self.driven:
            return
        wrecked = self.damage >= self.durability
        gas = held_keys['w'] or held_keys['up arrow'] or touch['gas']
        brake = held_keys['s'] or held_keys['down arrow'] or touch['brake']
        steer = (held_keys['a'] or held_keys['left arrow'] or touch['l']) - \
                (held_keys['d'] or held_keys['right arrow'] or touch['r'])
        if gas and not wrecked:
            self.speed = lerp(self.speed, self.max_speed, self.acceleration * dt)
        elif brake and not wrecked:
            self.speed = lerp(self.speed, -self.max_speed * 0.35, self.acceleration * dt)
        else:
            self.speed = lerp(self.speed, 0, 1.5 * dt)

        self.rotation_y += steer * 90 * dt * clamp(abs(self.speed) / 10, 0, 1) * \
            (1 if self.speed >= 0 else -1)
        direction = self.forward if self.speed >= 0 else -self.forward
        hit = raycast(
            self.world_position + Vec3(0, self.ray_height, 0), direction,
            distance=2.5 + abs(self.speed) * dt,
            ignore=(self, self.body), debug=False
        )
        if hit.hit and self.crash_cooldown <= 0:
            other = getattr(hit.entity, 'car', None)
            impact = abs(self.speed)
            if other is not None and other is not self:
                impact += abs(other.speed) * 0.5
            self.handle_collision(hit, other, impact)

        next_x = self.position.x + self.forward.x * self.speed * dt
        next_z = self.position.z + self.forward.z * self.speed * dt
        clamped_x = clamp(next_x, -WORLD + 2, WORLD - 2)
        clamped_z = clamp(next_z, -WORLD + 2, WORLD - 2)
        hit_bound = abs(next_x - clamped_x) > 0.001 or abs(next_z - clamped_z) > 0.001
        if hit_bound and abs(self.speed) > 5 and self.crash_cooldown <= 0:
            point = self.world_position + Vec3(0, self.ray_height, 0)
            self.take_damage((abs(self.speed) - 3) * 0.5, point)
            self.crash_cooldown = 0.7
            self.speed *= -0.25
            spawn_sparks(point)
            spawn_smoke(point)
        self.position = Vec3(clamped_x, self.position.y, clamped_z)
        for wheel in self.wheels:
            wheel.rotation_x += self.speed * dt * 60

        camera_distance = max(9, self.body_scale[2] * 1.8)
        camera_height = max(4.5, self.body_scale[1] * 2)
        target = self.position + self.up * camera_height - self.forward * camera_distance
        camera.position = lerp(camera.position, target, 6 * dt)
        camera.look_at(self.body)
        camera.rotation_z = 0

    def handle_collision(self, hit, other, impact):
        self.crash_cooldown = 0.7
        point = hit.world_point if hit.world_point is not None else self.world_position
        if other is not None and other is not self:
            other.crash_cooldown = 0.7
            self.take_damage(max(0, impact - 3) * 0.75, point)
            other.take_damage(max(0, impact + abs(other.speed) - 3) * 0.45, point)
            other.speed *= -0.25
        else:
            self.take_damage(max(0, impact - 3) * 0.9, point)
        if impact > 4:
            spawn_sparks(point)
            spawn_smoke(point)
        self.speed *= -0.25

    def take_damage(self, amount, point):
        if amount <= 0 or self.damage >= self.durability:
            return
        self.damage = min(self.durability, self.damage + amount)
        self.crashes += 1
        ratio = self.damage / self.durability
        if ratio > 0.65:
            self.body.color = color.rgb32(65, 65, 65)
        elif ratio > 0.3:
            self.body.color = color.rgb32(120, 90, 70)
        if self.damage >= self.durability:
            self.speed = 0

    def toggle(self):
        global active_car
        if self.driven:
            self.driven = False
            active_car = None
            player.enabled = True
            player.cursor.enabled = True
            player.position = self.position + self.right * (self.body_scale[0] / 2 + 1.5) + Vec3(0, 1, 0)
        elif distance_2d(self.position, player.position) < max(6, self.body_scale[2] / 2 + 3):
            if active_car is not None and active_car is not self:
                active_car.driven = False
                active_car.speed = 0
            self.driven = True
            active_car = self
            player.enabled = False
            player.cursor.enabled = False

    def reset(self):
        self.position = Vec3(self.spawn_position)
        self.rotation_y = 0
        self.speed = 0
        self.damage = 0
        self.crashes = 0
        self.crash_cooldown = 1
        self.body.color = self.base_color


car_specs = [
    dict(name='BMW X5', position=(-8, 0, -8), body_color=color.rgb32(35, 90, 200),
         max_speed=22, acceleration=2.8, durability=120,
         body_scale=(2.3, 1, 4.5), cabin_scale=(1.9, 0.8, 2.2),
         cabin_position=(0, 1.55, -0.2), style='suv', wheel_radius=0.45),
    dict(name='Lamborghini Aventador', position=(8, 0, -8), body_color=color.rgb32(240, 160, 20),
         max_speed=32, acceleration=4, durability=70,
         body_scale=(2.1, 0.55, 4.3), cabin_scale=(1.6, 0.45, 1.8),
         cabin_position=(0, 1, -0.3), style='supercar', wheel_radius=0.38),
    dict(name='ВАЗ 2110', position=(-8, 0, 8), body_color=color.rgb32(180, 40, 40),
         max_speed=15, acceleration=1.8, durability=50,
         body_scale=(1.8, 0.75, 4), cabin_scale=(1.5, 0.65, 1.8),
         cabin_position=(0, 1.25, -0.2), style='vaz', wheel_radius=0.35),
    dict(name='БелАЗ', position=(8, 0, 8), body_color=color.rgb32(230, 180, 20),
         max_speed=10, acceleration=1.2, durability=250,
         body_scale=(4.2, 2.4, 6.5), cabin_scale=(2.2, 1.4, 1.8),
         cabin_position=(0, 3, 2), style='belaz', wheel_radius=0.8),
]

cars = [Car(**spec) for spec in car_specs]
active_car = None


def select_car(index):
    global active_car
    if index < 0 or index >= len(cars) or active_car is cars[index]:
        return
    if active_car is not None:
        active_car.driven = False
        active_car.speed = 0
    active_car = cars[index]
    active_car.driven = True
    player.enabled = False
    player.cursor.enabled = False


def toggle_active_or_nearest():
    if active_car is not None:
        active_car.toggle()
        return
    nearest = min(cars, key=lambda car: distance_2d(car.position, player.position))
    if distance_2d(nearest.position, player.position) < max(6, nearest.body_scale[2] / 2 + 3):
        nearest.toggle()


def reset_cars():
    for car in cars:
        car.reset()


hud = Text(position=(-0.85, 0.48), scale=0.55, color=color.black)


def update():
    if active_car is None:
        if touch['f']:
            player.position += player.forward * player.speed * time.dt
        if touch['b']:
            player.position -= player.forward * player.speed * time.dt
        if touch['l']:
            player.rotation_y -= 90 * time.dt
        if touch['r']:
            player.rotation_y += 90 * time.dt
    for effect in effects[:]:
        if not effect.advance(time.dt):
            destroy(effect)
            effects.remove(effect)
    if active_car is not None:
        damage_percent = int(active_car.damage / active_car.durability * 100)
        state = 'WRECKED' if damage_percent >= 100 else 'DRIVING'
        hud.text = (
            'Geamb — аварии на машинах\n'
            '1 BMW X5 | 2 Lamborghini Aventador | 3 ВАЗ 2110 | 4 БелАЗ\n'
            f'{active_car.name}: {state}, скорость {abs(active_car.speed):.0f}, '
            f'повреждения {damage_percent}%, аварии {active_car.crashes}\n'
            'WASD/стрелки — управление | E — выйти | R — ремонт всех машин'
        )
    else:
        hud.text = (
            'Geamb — аварии на машинах\n'
            '1 BMW X5 | 2 Lamborghini Aventador | 3 ВАЗ 2110 | 4 БелАЗ\n'
            'WASD — ходьба | E — сесть в ближайшую машину | 1-4 — выбрать машину | R — ремонт'
        )


def input(key):
    if key == 'e':
        toggle_active_or_nearest()
    elif key in ('1', '2', '3', '4'):
        select_car(int(key) - 1)
    elif key == 'r':
        reset_cars()


class TouchButton(Button):
    def __init__(self, label, action=None, callback=None, **kwargs):
        btn_color = kwargs.pop('color', color.rgba32(255, 255, 255, 60))
        btn_scale = kwargs.pop('scale', 0.14)
        super().__init__(text=label, scale=btn_scale, color=btn_color,
                         highlight_color=color.rgba32(255, 255, 255, 120),
                         pressed_color=color.rgba32(255, 255, 255, 160), **kwargs)
        self.text_entity.color = color.white
        self.text_entity.scale *= 0.8
        self.action = action
        self.callback = callback
        self.was_pressed = False

    def update(self):
        pressed = mouse.hovered_entity is self and mouse.left
        if self.callback is not None:
            if pressed and not self.was_pressed:
                self.callback()
        elif self.action is not None:
            touch[self.action] = pressed
        self.was_pressed = pressed


pad_y = -0.32
TouchButton('▲', 'f', position=(-0.42, pad_y + 0.16))
TouchButton('▼', 'b', position=(-0.42, pad_y - 0.16))
TouchButton('◀', 'l', position=(-0.60, pad_y))
TouchButton('▶', 'r', position=(-0.24, pad_y))
TouchButton('GAS', 'gas', position=(0.42, pad_y + 0.10), color=color.rgba32(80, 200, 80, 70))
TouchButton('BRK', 'brake', position=(0.42, pad_y - 0.18), color=color.rgba32(220, 80, 80, 70))
TouchButton('E', callback=toggle_active_or_nearest, position=(0.24, pad_y), color=color.rgba32(80, 120, 220, 70))
TouchButton('R', callback=reset_cars, position=(0.24, pad_y - 0.18), color=color.rgba32(220, 160, 60, 70))
for index, label in enumerate(('1', '2', '3', '4')):
    TouchButton(label, callback=lambda i=index: select_car(i),
                position=(0.30 + index * 0.11, 0.42), scale=0.10)

app.run()
