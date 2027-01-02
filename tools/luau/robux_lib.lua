local B = {}
B._rest = {}
B._faceLabels = {}
local Players = game:GetService("Players")
local Lighting = game:GetService("Lighting")

function B.part(parent, name, size, cf, color, material)
  local p = Instance.new("Part")
  p.Name = name
  p.Size = size
  p.CFrame = cf
  p.Color = color
  if material then p.Material = material end
  p.Anchored = true
  p.TopSurface = Enum.SurfaceType.Smooth
  p.BottomSurface = Enum.SurfaceType.Smooth
  p.Parent = parent
  return p
end

function B.sign(parent, name, size, cf, text, bg, fg)
  local p = B.part(parent, name, size, cf, bg, Enum.Material.SmoothPlastic)
  local g = Instance.new("SurfaceGui")
  g.Face = Enum.NormalId.Front
  g.LightInfluence = 0
  g.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
  g.PixelsPerStud = 80
  g.Parent = p
  local t = Instance.new("TextLabel")
  t.Size = UDim2.fromScale(1, 1)
  t.BackgroundTransparency = 1
  t.Text = text
  t.TextColor3 = fg
  t.TextScaled = true
  t.Font = Enum.Font.GothamBlack
  t.Parent = g
  return p
end

function B.buildR6(name, colors, female)
  local desc = Instance.new("HumanoidDescription")
  desc.HeadColor = colors.head
  desc.TorsoColor = colors.torso
  desc.LeftArmColor = colors.larm or colors.head
  desc.RightArmColor = colors.rarm or colors.head
  desc.LeftLegColor = colors.lleg or colors.torso
  desc.RightLegColor = colors.rleg or colors.lleg or colors.torso
  local model = Players:CreateHumanoidModelFromDescription(desc, Enum.HumanoidRigType.R6)
  model.Name = name
  local hum = model:FindFirstChildOfClass("Humanoid")
  local anim = model:FindFirstChild("Animate", true)
  if anim then anim:Destroy() end
  if hum and not hum:FindFirstChildOfClass("Animator") then
    local a = Instance.new("Animator")
    a.Parent = hum
  end
  local rest = {}
  for _, d in ipairs(model:GetDescendants()) do
    if d:IsA("Motor6D") then rest[d.Name] = d.C0 end
  end
  B._rest[name] = rest
  model:SetAttribute("Female", female == true)
  return model
end

function B.pose(model, pose)
  local rest = B._rest[model.Name]
  if not rest then return end
  for _, d in ipairs(model:GetDescendants()) do
    if d:IsA("Motor6D") and rest[d.Name] then
      local e = pose[d.Name]
      if e then
        d.C0 = rest[d.Name] * CFrame.Angles(math.rad(e[1] or 0), math.rad(e[2] or 0), math.rad(e[3] or 0))
      else
        d.C0 = rest[d.Name]
      end
    end
  end
end

function B.moveTo(model, x, y, z, yawDeg)
  local hrp = model:FindFirstChild("HumanoidRootPart", true)
  if not hrp then error("no HRP in " .. model.Name) end
  local desired = CFrame.new(x, y, z) * CFrame.Angles(0, math.rad(yawDeg or 0), 0)
  local delta = desired * hrp.CFrame:Inverse()
  model:PivotTo(delta * model:GetPivot())
end

function B.faceCard(model)
  local head = model:FindFirstChild("Head")
  if not head then return nil end
  local decal = head:FindFirstChildOfClass("Decal")
  if decal then decal.Transparency = 1 end
  local card = Instance.new("Part")
  card.Name = "FaceCard"
  card.Size = Vector3.new(1.25, 1.25, 0.05)
  card.Transparency = 1
  card.CanCollide = false
  card.CastShadow = false
  card.Massless = true
  card.Anchored = false
  local w = Instance.new("Weld")
  w.Part0 = head
  w.Part1 = card
  w.C0 = CFrame.new(0, 0, -0.62)
  w.Parent = card
  card.Parent = model
  local g = Instance.new("SurfaceGui")
  g.Face = Enum.NormalId.Front
  g.LightInfluence = 0
  g.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
  g.PixelsPerStud = 400
  g.Parent = card
  local im = Instance.new("ImageLabel")
  im.BackgroundTransparency = 1
  im.Size = UDim2.fromScale(1, 1)
  im.Parent = g
  B._faceLabels[model.Name] = im
  return im
end

function B.setFace(model, file)
  local im = B._faceLabels[model.Name]
  if im then im.Image = "rbxasset://textures/robuxfaces/" .. file end
end

function B.faceFile(model, base)
  local prefix = model:GetAttribute("Female") and "f_" or "m_"
  return prefix .. base .. ".png"
end

function B.weldBox(model, anchorPart, name, size, offsetCF, color, material)
  local p = Instance.new("Part")
  p.Name = name
  p.Size = size
  p.Color = color
  if material then p.Material = material end
  p.Anchored = false
  p.CanCollide = false
  p.CastShadow = false
  p.Massless = true
  p.TopSurface = Enum.SurfaceType.Smooth
  p.BottomSurface = Enum.SurfaceType.Smooth
  local w = Instance.new("Weld")
  w.Part0 = anchorPart
  w.Part1 = p
  w.C0 = offsetCF
  w.Parent = p
  p.Parent = model
  p.CFrame = anchorPart.CFrame * offsetCF
  return p
end

function B.baconHair(model, color)
  local head = model:FindFirstChild("Head")
  local m = Enum.Material.SmoothPlastic
  B.weldBox(model, head, "HairTop", Vector3.new(1.26, 0.2, 1.26), CFrame.new(0, 0.62, 0), color, m)
  for _, x in ipairs({-0.44, -0.22, 0, 0.22, 0.44}) do
    B.weldBox(model, head, "HairFront", Vector3.new(0.22, 0.42, 0.12), CFrame.new(x, 0.52, -0.6), color, m)
    B.weldBox(model, head, "HairBack", Vector3.new(0.22, 1.35, 0.12), CFrame.new(x, -0.05, 0.6), color, m)
  end
  for _, sx in ipairs({-1, 1}) do
    B.weldBox(model, head, "HairSide", Vector3.new(0.12, 1.05, 0.55), CFrame.new(sx * 0.62, 0.1, -0.05), color, m)
  end
end

function B.hairCap(model, color)
  local head = model:FindFirstChild("Head")
  B.weldBox(model, head, "HairCap", Vector3.new(1.28, 0.34, 1.28), CFrame.new(0, 0.55, 0.04), color, Enum.Material.SmoothPlastic)
  B.weldBox(model, head, "HairBack", Vector3.new(1.28, 0.9, 0.14), CFrame.new(0, 0.05, 0.62), color, Enum.Material.SmoothPlastic)
end

function B.partyHat(model, color)
  local head = model:FindFirstChild("Head")
  local hat = Instance.new("Part")
  hat.Name = "PartyHat"
  hat.Shape = Enum.PartType.Cylinder
  hat.Size = Vector3.new(0.62, 0.55, 0.62)
  hat.Color = color
  hat.Material = Enum.Material.SmoothPlastic
  hat.Anchored = false
  hat.CanCollide = false
  hat.CastShadow = false
  hat.Massless = true
  local off = CFrame.new(0.28, 0.95, 0) * CFrame.Angles(0, 0, math.rad(78))
  local w = Instance.new("Weld")
  w.Part0 = head
  w.Part1 = hat
  w.C0 = off
  w.Parent = hat
  hat.Parent = model
  hat.CFrame = head.CFrame * off
  local pom = Instance.new("Part")
  pom.Name = "Pom"
  pom.Shape = Enum.PartType.Ball
  pom.Size = Vector3.new(0.3, 0.3, 0.3)
  pom.Color = Color3.fromRGB(255, 255, 255)
  pom.Anchored = false
  pom.CanCollide = false
  pom.CastShadow = false
  pom.Massless = true
  local off2 = CFrame.new(0.52, 1.22, 0)
  local w2 = Instance.new("Weld")
  w2.Part0 = head
  w2.Part1 = pom
  w2.C0 = off2
  w2.Parent = pom
  pom.Parent = model
  pom.CFrame = head.CFrame * off2
end

function B.policeCap(model, color)
  local head = model:FindFirstChild("Head")
  local cap = Instance.new("Part")
  cap.Name = "PoliceCap"
  cap.Shape = Enum.PartType.Cylinder
  cap.Size = Vector3.new(1.05, 0.34, 1.05)
  cap.Color = color
  cap.Material = Enum.Material.SmoothPlastic
  cap.Anchored = false
  cap.CanCollide = false
  cap.CastShadow = false
  cap.Massless = true
  local off = CFrame.new(0, 0.72, 0) * CFrame.Angles(0, 0, math.rad(90))
  local w = Instance.new("Weld")
  w.Part0 = head
  w.Part1 = cap
  w.C0 = off
  w.Parent = cap
  cap.Parent = model
  cap.CFrame = head.CFrame * off
  B.weldBox(model, head, "CapBrim", Vector3.new(0.95, 0.09, 0.55), CFrame.new(0, 0.6, -0.78), color, Enum.Material.SmoothPlastic)
end

function B.daylight()
  settings().Rendering.EditQualityLevel = Enum.QualityLevel.Level21
  Lighting.Brightness = 3.2
  Lighting.ShadowSoftness = 0.3
  Lighting.ClockTime = 13.2
  Lighting.FogEnd = 240
  Lighting.FogStart = 70
  Lighting.FogColor = Color3.fromRGB(185, 210, 232)
  Lighting.GlobalShadows = true
  local OURS = { RobuxCC = true }
  for _, root in ipairs({ Lighting, workspace.CurrentCamera }) do
    for _, e in ipairs(root:GetDescendants()) do
      if e:IsA("PostEffect") and (not OURS[e.Name] or e:IsA("DepthOfFieldEffect") or e:IsA("BlurEffect")) then
        e.Enabled = false
      end
    end
  end
  local cc = Lighting:FindFirstChild("RobuxCC")
  if not cc then
    cc = Instance.new("ColorCorrectionEffect")
    cc.Name = "RobuxCC"
    cc.Parent = Lighting
  end
  cc.Enabled = true
  cc.Saturation = 0.55
  cc.Contrast = 0.06
  cc.Brightness = 0.02
end

function B.clearAll()
  for _, n in ipairs({ "Place1Set", "Place2Set", "Place3Set", "Place4Set", "Place5Set", "Baseplate", "SpawnLocation" }) do
    local t = workspace:FindFirstChild(n)
    if t then t:Destroy() end
  end
  local terr = workspace:FindFirstChild("Terrain")
  if terr then pcall(function() terr:Clear() end) end
end

B.POSES = {
  panic = { ["Left Shoulder"] = { 0, 0, 95 }, ["Right Shoulder"] = { 0, 0, -95 }, ["Neck"] = { -8, 0, 0 } },
  point = { ["Right Shoulder"] = { -85, 0, -12 }, ["Left Shoulder"] = { 0, 0, 18 }, ["Neck"] = { 0, -12, 0 } },
  kick = { ["Right Hip"] = { -78, 0, 0 }, ["Right Shoulder"] = { 0, 0, -35 }, ["Left Shoulder"] = { 0, 0, 35 }, ["Neck"] = { -5, 0, 0 } },
  film = { ["Right Shoulder"] = { -62, 0, -18 }, ["Left Shoulder"] = { 0, 0, 12 }, ["Neck"] = { 0, 14, 0 } },
  worried = { ["Left Shoulder"] = { -28, 0, 22 }, ["Right Shoulder"] = { -28, 0, -22 }, ["Neck"] = { 16, 0, 0 } },
  akimbo = { ["Left Shoulder"] = { -18, 0, 42 }, ["Right Shoulder"] = { -18, 0, -42 } },
  clutch = { ["Left Shoulder"] = { 0, 0, 150 }, ["Right Shoulder"] = { 0, 0, -150 }, ["Neck"] = { 10, 0, 0 } },
  sit = { ["Left Hip"] = { -85, 0, 0 }, ["Right Hip"] = { -85, 0, 0 }, ["Left Shoulder"] = { -12, 0, 8 }, ["Right Shoulder"] = { -12, 0, -8 } },
  clap = { ["Left Shoulder"] = { -55, 0, 25 }, ["Right Shoulder"] = { -55, 0, -25 } },
  armsUp = { ["Left Shoulder"] = { 0, 0, 165 }, ["Right Shoulder"] = { 0, 0, -165 } },
}

function B.walkPose(phase)
  local sw = math.sin(phase)
  return {
    ["Left Shoulder"] = { sw * 26, 0, 4 },
    ["Right Shoulder"] = { -sw * 26, 0, -4 },
    ["Left Hip"] = { -sw * 22, 0, 0 },
    ["Right Hip"] = { sw * 22, 0, 0 },
  }
end

function B.citizen(name, torso, legs, skin, hairColor, female, hatKind)
  local model = B.buildR6(name, { head = skin, torso = torso, larm = skin, rarm = skin, lleg = legs, rleg = legs }, female)
  if hatKind == "party" then
    B.partyHat(model, Color3.fromRGB(90, 180, 240))
  elseif hatKind == "cap" then
    B.hairCap(model, hairColor)
  elseif hatKind == "beanie" then
    local head0 = model:FindFirstChild("Head")
    local beanie = B.weldBox(model, head0, "Beanie", Vector3.new(1.38, 0.55, 1.38), CFrame.new(0, 0.48, 0) * CFrame.Angles(0, 0, math.rad(90)), hairColor, Enum.Material.SmoothPlastic)
    beanie.Shape = Enum.PartType.Cylinder
  elseif hatKind == "headphones" then
    B.hairCap(model, hairColor)
    local head0 = model:FindFirstChild("Head")
    for _, sx in ipairs({-1, 1}) do
      B.weldBox(model, head0, "EarCup", Vector3.new(0.28, 0.75, 0.65), CFrame.new(sx * 0.72, 0.05, 0), Color3.fromRGB(190, 40, 60), Enum.Material.SmoothPlastic)
    end
    B.weldBox(model, head0, "HeadBand", Vector3.new(1.55, 0.22, 0.3), CFrame.new(0, 0.72, 0), Color3.fromRGB(190, 40, 60), Enum.Material.SmoothPlastic)
  elseif hatKind == "sunglasses" then
    B.hairCap(model, hairColor)
    local head0 = model:FindFirstChild("Head")
    local shades = B.weldBox(model, head0, "Shades", Vector3.new(1.5, 0.38, 0.14), CFrame.new(0, 0.08, -0.66), Color3.fromRGB(25, 25, 32), Enum.Material.SmoothPlastic)
    shades.Reflectance = 0.5
  elseif hatKind == "mohawk" then
    local head0 = model:FindFirstChild("Head")
    B.weldBox(model, head0, "Mohawk", Vector3.new(0.26, 0.95, 1.15), CFrame.new(0, 0.95, 0), hairColor, Enum.Material.SmoothPlastic)
  elseif hatKind == "tophat" then
    local head0 = model:FindFirstChild("Head")
    local top = B.weldBox(model, head0, "TopHat", Vector3.new(1.15, 1.6, 1.15), CFrame.new(0, 1.3, 0) * CFrame.Angles(0, 0, math.rad(90)), Color3.fromRGB(25, 25, 30), Enum.Material.SmoothPlastic)
    top.Shape = Enum.PartType.Cylinder
    local brim = B.weldBox(model, head0, "TopHatBrim", Vector3.new(1.95, 0.14, 1.95), CFrame.new(0, 0.58, 0), Color3.fromRGB(25, 25, 30), Enum.Material.SmoothPlastic)
    brim.Shape = Enum.PartType.Cylinder
    brim.CFrame = head0.CFrame * CFrame.new(0, 0.58, 0) * CFrame.Angles(0, 0, math.rad(90))
  elseif hatKind == "bald" then
  elseif hatKind == "bun" then
    B.hairCap(model, hairColor)
    local head = model:FindFirstChild("Head")
    B.weldBox(model, head, "HairBun", Vector3.new(0.5, 0.5, 0.5), CFrame.new(0, 0.85, 0.45), hairColor, Enum.Material.SmoothPlastic)
  else
    B.hairCap(model, hairColor)
  end
  B.faceCard(model)
  B.setFace(model, B.faceFile(model, "grin"))
  return model
end

function B.addMeter(model)
  local torso = model:FindFirstChild("Torso")
  local mg = Instance.new("SurfaceGui")
  mg.LightInfluence = 0
  mg.Face = Enum.NormalId.Front
  mg.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
  mg.PixelsPerStud = 90
  mg.Parent = torso
  local bg = Instance.new("Frame")
  bg.Size = UDim2.fromScale(0.92, 0.3)
  bg.Position = UDim2.fromScale(0.04, 0.1)
  bg.BackgroundColor3 = Color3.fromRGB(22, 22, 28)
  bg.BorderSizePixel = 0
  bg.Parent = mg
  local fill = Instance.new("Frame")
  fill.Size = UDim2.fromScale(0, 1)
  fill.BackgroundColor3 = Color3.fromRGB(60, 220, 95)
  fill.BorderSizePixel = 0
  fill.Parent = bg
  local label = Instance.new("TextLabel")
  label.Size = UDim2.fromScale(1, 1)
  label.BackgroundTransparency = 1
  label.Text = "TEAR TAX"
  label.TextColor3 = Color3.fromRGB(255, 255, 255)
  label.TextScaled = true
  label.Font = Enum.Font.GothamBlack
  label.Parent = bg
  local amt = Instance.new("TextLabel")
  amt.Size = UDim2.fromScale(0.92, 0.2)
  amt.Position = UDim2.fromScale(0.04, 0.42)
  amt.BackgroundTransparency = 1
  amt.Text = "0 ROBUX"
  amt.TextColor3 = Color3.fromRGB(255, 90, 90)
  amt.TextScaled = true
  amt.Font = Enum.Font.GothamBlack
  amt.Parent = mg
  return { fill = fill, amt = amt }
end

function B.setMeter(meter, pct)
  if meter then
    meter.fill.Size = UDim2.fromScale(math.clamp(pct, 0, 1), 1)
    meter.amt.Text = tostring(math.floor(math.clamp(pct, 0, 1) * 10000)) .. " ROBUX"
  end
end

function B.neonSign(parent, name, size, cframe, text, color)
  local p = B.part(parent, name, size, cframe, Color3.fromRGB(28, 24, 40), Enum.Material.SmoothPlastic)
  local g = Instance.new("SurfaceGui")
  g.LightInfluence = 0
  g.Face = Enum.NormalId.Front
  g.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
  g.PixelsPerStud = 80
  g.Parent = p
  local t = Instance.new("TextLabel")
  t.Size = UDim2.fromScale(1, 1)
  t.BackgroundTransparency = 1
  t.Text = text
  t.TextColor3 = color
  t.TextScaled = true
  t.Font = Enum.Font.GothamBlack
  t.Parent = g
  return p
end

return B
